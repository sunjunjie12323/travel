"""FastAPI AI 服务：工厂 + 路由 + 校验 + 限流 + 错误映射。

契约见 design.md §2.4 C-HTTP@1。所有配置来自 `AIConfig`，业务逻辑在
`GuideService` / `ExploreService`，本模块不读环境变量，也不拼 prompt。
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import re
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, AsyncIterator, Awaitable, Callable

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

if __package__:
    from . import travel_chat, story_service, story_editor
    from .guide_model import GuideModel
    from .ai_config import AIConfig, load_config
    from .explore_service import ExploreQuery, ExploreService
    from .flyai_client import FlyAIClient, FlyAIConfig, FlyAIError
    from .guide_service import GuideService
    from .providers import ProviderError, build_provider
else:  # 以顶层模块方式启动，如 uvicorn ai_service:app
    import travel_chat, story_service, story_editor
    from guide_model import GuideModel
    from ai_config import AIConfig, load_config  # type: ignore[no-redef]
    from explore_service import ExploreQuery, ExploreService  # type: ignore[no-redef]
    from flyai_client import FlyAIClient, FlyAIConfig, FlyAIError  # type: ignore[no-redef]
    from guide_service import GuideService  # type: ignore[no-redef]
    from providers import ProviderError, build_provider  # type: ignore[no-redef]

LOGGER = logging.getLogger("ai_service")


CST = timezone(timedelta(hours=8))

IMAGE_DATA_URL_RE = re.compile(r"^data:image/(jpeg|png|webp);base64,(.*)$", re.DOTALL)

ERROR_STATUS = {
    "ai_not_configured": 503,
    "ai_timeout": 504,
    "ai_upstream_error": 502,
    "ai_invalid_json": 422,
    "ai_empty_content": 502,
    "bad_request": 400,
    "payload_too_large": 413,
    "rate_limited": 429,
    "flyai_unavailable": 502,
    "flyai_timeout": 504,
}

ERROR_MESSAGES = {
    "ai_not_configured": "AI 导游未配置",
    "ai_timeout": "AI 服务响应超时",
    "ai_upstream_error": "AI 服务暂时不可用",
    "ai_invalid_json": "AI 返回内容无法解析",
    "ai_empty_content": "AI 未返回内容",
    "bad_request": "请求参数不合法",
    "payload_too_large": "请求体过大",
    "rate_limited": "AI 请求过于频繁",
    "flyai_unavailable": "飞猪数据暂时不可用，请稍后重试",
    "flyai_timeout": "飞猪数据服务响应超时",
}

FLYAI_ERROR_CODES = ("flyai_unavailable", "flyai_timeout")


class ApiError(Exception):
    def __init__(self, code: str, message: str = "", status: int | None = None) -> None:
        self.code = code
        self.status = status or ERROR_STATUS.get(code, 502)
        self.message = message or ERROR_MESSAGES.get(code) or "服务异常"
        super().__init__(self.message)


class RateLimiter:
    """按客户端 IP 的滑动窗口限流，超限抛 `rate_limited`。"""

    def __init__(self, window: float, max_requests: int) -> None:
        self.window = window
        self.max_requests = max_requests
        self._hits: dict[str, list[float]] = {}

    def check(self, key: str) -> None:
        now = time.monotonic()
        if len(self._hits) > 1024:
            self._prune(now)
        hits = [stamp for stamp in self._hits.get(key, ()) if now - stamp < self.window]
        if len(hits) >= self.max_requests:
            self._hits[key] = hits
            raise ApiError("rate_limited")
        hits.append(now)
        self._hits[key] = hits

    def _prune(self, now: float) -> None:
        stale = [key for key, stamps in self._hits.items() if not stamps or now - stamps[-1] >= self.window]
        for key in stale:
            self._hits.pop(key, None)


def _new_request_id() -> str:
    return "r-" + uuid.uuid4().hex[:8]


def _error_body(code: str, message: str, request_id: str) -> dict[str, Any]:
    return {
        "ok": False,
        "error": {"code": code, "message": message or ERROR_MESSAGES.get(code) or "服务异常"},
        "requestId": request_id,
    }


def _text(value: Any) -> str:
    return value if isinstance(value, str) else ""


def _as_list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _client_ip(request: Request) -> str:
    client = request.client
    return client.host if client and client.host else "unknown"


def _declared_length(request: Request) -> int | None:
    raw = request.headers.get("content-length")
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        return None


async def _read_payload(request: Request, max_body_bytes: int) -> dict[str, Any]:
    declared = _declared_length(request)
    if declared is not None and declared > max_body_bytes:
        raise ApiError("payload_too_large")
    raw = await request.body()
    if len(raw) > max_body_bytes:
        raise ApiError("payload_too_large")
    if not raw:
        raise ApiError("bad_request", "请求体为空")
    try:
        payload = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        raise ApiError("bad_request", "请求体不是合法 JSON") from None
    if not isinstance(payload, dict):
        raise ApiError("bad_request", "请求体必须是 JSON 对象")
    return payload


def _normalized_image(value: Any, max_image_bytes: int) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ApiError("bad_request", "缺少图片")
    match = IMAGE_DATA_URL_RE.match(value.strip())
    if not match:
        raise ApiError("bad_request", "图片格式不支持")
    encoded = re.sub(r"\s+", "", match.group(2))
    if not encoded:
        raise ApiError("bad_request", "图片内容为空")
    try:
        decoded = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise ApiError("bad_request", "图片编码不合法") from None
    if not decoded:
        raise ApiError("bad_request", "图片内容为空")
    if len(decoded) > max_image_bytes:
        raise ApiError("payload_too_large", "图片过大")
    return f"data:image/{match.group(1)};base64,{encoded}"


def _normalized_history(value: Any) -> list[dict[str, str]]:
    history: list[dict[str, str]] = []
    for item in _as_list(value):
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role in ("user", "assistant") and isinstance(content, str) and content.strip():
            history.append({"role": role, "content": content})
    return history


def _normalized_interests(value: Any, max_interests: int) -> list[str]:
    interests: list[str] = []
    for item in _as_list(value):
        if not isinstance(item, str):
            continue
        label = item.strip()
        if label and label not in interests:
            interests.append(label)
        if len(interests) >= max_interests:
            break
    return interests


def _normalized_date(value: Any) -> str:
    text = _text(value).strip()
    try:
        datetime.strptime(text, "%Y-%m-%d")
    except ValueError:
        return ""
    return text


def _normalized_price(value: Any) -> int | None:
    if value is None or value == "":
        return None
    try:
        price = int(float(value))
    except (TypeError, ValueError):
        return None
    return price if price > 0 else None


def _handle_guide(guide: GuideService, max_image_bytes: int) -> Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]:
    async def handler(payload: dict[str, Any]) -> dict[str, Any]:
        image = _normalized_image(payload.get("image"), max_image_bytes)
        hint = {
            "city": _text(payload.get("city")).strip(),
            "place": _text(payload.get("place")).strip(),
        }
        return {"guide": await guide.build(image, hint)}

    return handler


def _handle_followup(guide: GuideService) -> Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]:
    async def handler(payload: dict[str, Any]) -> dict[str, Any]:
        guide_payload = payload.get("guide")
        if not isinstance(guide_payload, dict):
            raise ApiError("bad_request", "缺少讲解内容")
        question = _text(payload.get("question")).strip()
        if not question:
            raise ApiError("bad_request", "请输入追问内容")
        result = await guide.followup(guide_payload, question, _normalized_history(payload.get("history")))
        return {
            "answer": _text(result.get("answer")),
            "facts": _as_list(result.get("facts")),
            "legends": _as_list(result.get("legends")),
            "sources": _as_list(result.get("sources")),
        }

    return handler


def _handle_explore(explore: ExploreService, max_interests: int) -> Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]:
    async def handler(payload: dict[str, Any]) -> dict[str, Any]:
        city = _text(payload.get("city")).strip()
        if not city:
            raise ApiError("bad_request", "请填写城市")
        query = ExploreQuery(
            city=city,
            start_date=_normalized_date(payload.get("startDate")),
            end_date=_normalized_date(payload.get("endDate")),
            origin=_text(payload.get("origin")).strip(),
            interests=tuple(_normalized_interests(payload.get("interests"), max_interests)),
            max_price=_normalized_price(payload.get("maxPrice")),
            notes=_text(payload.get("notes")).strip(),
        )
        outcome = await explore.run(query)
        return {
            "city": outcome.city,
            "interests": outcome.interests,
            "pois": outcome.pois,
            "hotels": outcome.hotels,
            "flights": outcome.flights,
            "plan": outcome.plan,
            "planner": outcome.planner if outcome.planner in ("model", "rule") else "rule",
            "degraded": outcome.degraded,
            "fetchedAt": datetime.now(CST).isoformat(),
        }

    return handler


def _services(
    config: AIConfig,
    services: dict[str, Any] | None,
) -> tuple[GuideService, ExploreService, FlyAIClient, RateLimiter, Any]:
    provided = services or {}
    flyai = provided.get("flyai") or FlyAIClient(
        FlyAIConfig(
            bundle_path=config.flyai_bundle,
            timeout=config.flyai_timeout,
            cache_ttl=config.flyai_cache_ttl,
        )
    )
    provider = provided.get("provider") or build_provider(config)
    guide = provided.get("guide") or GuideService(provider)
    explore = provided.get("explore") or ExploreService(flyai, guide, config)
    limiter = provided.get("rate_limiter") or RateLimiter(config.rate_limit_window, config.rate_limit_requests)
    return guide, explore, flyai, limiter, provider


def create_app(config: AIConfig | None = None, services: dict[str, Any] | None = None) -> FastAPI:
    cfg = config or load_config()
    guide, explore, flyai, limiter, provider = _services(cfg, services)
    conversation = (services or {}).get("conversation") or provider

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        if conversation is not provider:
            await conversation.aclose()
        aclose = getattr(provider, "aclose", None)
        if callable(aclose):
            await aclose()

    app = FastAPI(title="AI 旅行智能体服务", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.state.config = cfg
    app.state.rate_limiter = limiter

    async def _run_ai(
        request: Request,
        kind: str,
        handler: Callable[[dict[str, Any]], Awaitable[dict[str, Any]]],
        timeout: float,
        timeout_code: str,
    ) -> JSONResponse:
        request_id = _new_request_id()
        started = time.monotonic()
        status_code = 500
        try:
            request.app.state.rate_limiter.check(_client_ip(request))
            payload = await _read_payload(request, cfg.max_body_bytes)
            result = await asyncio.wait_for(handler(payload), timeout)
            status_code = 200
            body: dict[str, Any] = {"ok": True, **result, "requestId": request_id}
        except ApiError as exc:
            status_code = exc.status
            body = _error_body(exc.code, exc.message, request_id)
        except asyncio.TimeoutError:
            status_code = ERROR_STATUS[timeout_code]
            body = _error_body(timeout_code, "", request_id)
        except ProviderError as exc:
            code = exc.code if exc.code in ERROR_STATUS else "ai_upstream_error"
            status_code = ERROR_STATUS[code]
            body = _error_body(code, exc.message, request_id)
        except FlyAIError as exc:
            code = exc.code if exc.code in FLYAI_ERROR_CODES else "flyai_unavailable"
            status_code = ERROR_STATUS[code]
            body = _error_body(code, "", request_id)
        except Exception:
            LOGGER.exception("ai kind=%s requestId=%s unhandled error", kind, request_id)
            status_code = 500
            body = _error_body("internal_error", "AI 服务内部错误", request_id)
        finally:
            LOGGER.info(
                "ai kind=%s requestId=%s ms=%d status=%s",
                kind,
                request_id,
                int((time.monotonic() - started) * 1000),
                status_code,
            )
        return JSONResponse(status_code=status_code, content=body)

    @app.get("/health")
    async def health() -> dict[str, Any]:
        provider = cfg.provider
        return {
            "ok": True,
            "provider": provider.name if provider else "none",
            "providerRequested": cfg.provider_requested,
            "providerReason": cfg.provider_reason,
            "configured": provider is not None,
            "flyai": flyai.available(),
            "visionModel": provider.vision_model if provider else "",
            "textModel": provider.text_model if provider else "",
            "interests": list(cfg.interests),
            "maxInterests": cfg.max_interests,
        }

    guide_handler = _handle_guide(guide, cfg.max_image_bytes)
    followup_handler = _handle_followup(guide)
    explore_handler = _handle_explore(explore, cfg.max_interests)

    async def chat_handler(payload: dict[str, Any]) -> dict[str, Any]:
        message = _text(payload.get("message")).strip()
        if not 1 <= len(message) <= 1200:
            raise ApiError("bad_request", "请输入 1 至 1200 字的旅行需求")
        today = _normalized_date(payload.get("today")) or datetime.now(CST).date().isoformat()
        return await travel_chat.respond(conversation, payload, _normalized_history(payload.get("history")), today)

    async def story_handler(payload: dict[str, Any]) -> dict[str, Any]:
        try:
            if payload.get("stage") == "edition":
                thumbnails = payload.get("thumbnails", [])
                if not isinstance(thumbnails, list) or len(thumbnails) > 24:
                    raise ValueError("最多选择 24 张缩略图")
                if thumbnails and payload.get("shareThumbnails") is not True:
                    raise ValueError("需要先确认使用 GPT 读图")
                images = [_normalized_image(v, 140 * 1024) for v in thumbnails]
                return await story_editor.edit(conversation, payload, images)
            return await story_service.compose(payload, lambda data: _normalized_image(data, cfg.max_image_bytes))
        except ValueError as exc:
            raise ApiError("bad_request", str(exc)) from exc
        except story_service.StoryError as exc:
            raise ApiError("story_unavailable", str(exc), status=424) from exc

    @app.post("/storybook")
    async def storybook(request: Request) -> JSONResponse:
        return await _run_ai(request, "storybook", story_handler, 300, "ai_timeout")

    @app.post("/travel-chat")
    async def travel_chat_route(request: Request) -> JSONResponse:
        return await _run_ai(request, "travel-chat", chat_handler, cfg.guide_timeout, "ai_timeout")

    @app.post("/guide")
    async def guide_route(request: Request) -> JSONResponse:
        return await _run_ai(request, "guide", guide_handler, cfg.guide_timeout, "ai_timeout")

    @app.post("/guide/followup")
    async def guide_followup(request: Request) -> JSONResponse:
        return await _run_ai(request, "followup", followup_handler, cfg.guide_timeout, "ai_timeout")

    @app.post("/explore")
    async def explore_route(request: Request) -> JSONResponse:
        return await _run_ai(request, "explore", explore_handler, cfg.explore_timeout, "flyai_timeout")

    return app


app = create_app(services={"conversation": GuideModel()})
