"""集中配置：整个后端唯一读取环境变量的地方。

其他模块只接收这里产出的 `AIConfig` / `ProviderConfig`，不再访问 `os.environ`。
数值、路径与可调开关集中在此；模型名与接入点默认值由各 provider 模块声明，
避免同一事实出现两份。
"""
from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping

log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_FLYAI_BUNDLE = ROOT / "tools" / "flyai-cli" / "dist" / "flyai-bundle.cjs"
NPM_FLYAI_BUNDLE = ROOT / "tools" / "node_modules" / "@fly-ai" / "flyai-cli" / "dist" / "flyai-bundle.cjs"

PROVIDER_AUTO = "auto"
PROVIDER_DASHSCOPE = "dashscope"
PROVIDER_ARK = "ark"
PROVIDER_MOMA = "moma"
PROVIDER_OLLAMA = "ollama"
PROVIDER_NONE = "none"
PROVIDER_CHOICES = (PROVIDER_AUTO, PROVIDER_DASHSCOPE, PROVIDER_ARK, PROVIDER_MOMA, PROVIDER_OLLAMA, PROVIDER_NONE)

REASON_OK = "ok"
REASON_DISABLED = "disabled"

DEFAULT_TIMEOUT = 90.0
DEFAULT_MAX_POIS = 12
DEFAULT_MAX_HOTELS = 6
DEFAULT_MAX_FLIGHTS = 5
DEFAULT_STOPS_PER_DAY = 3
DEFAULT_MAX_BODY_BYTES = 4 * 1024 * 1024
DEFAULT_MAX_IMAGE_BYTES = 3 * 1024 * 1024
DEFAULT_GUIDE_TIMEOUT = 90.0
DEFAULT_EXPLORE_TIMEOUT = 45.0
DEFAULT_RATE_LIMIT_WINDOW = 60.0
DEFAULT_RATE_LIMIT_REQUESTS = 10
DEFAULT_FLYAI_TIMEOUT = 30.0
DEFAULT_FLYAI_CACHE_TTL = 600.0
DEFAULT_MAX_INTERESTS = 3

INTERESTS: tuple[str, ...] = (
    "博物馆",
    "历史古迹",
    "地标建筑",
    "夜游",
    "非遗",
    "亲子",
    "美食",
    "自然风光",
)

# 显式兴趣检索策略：能对上 FlyAI 分类的走 category，其余走 keyword。
# 不使用「先试 category 再试 keyword」的试错路径，映射即事实。
INTEREST_QUERIES: dict[str, dict[str, str]] = {
    "博物馆": {"category": "博物馆"},
    "历史古迹": {"category": "历史古迹"},
    "地标建筑": {"category": "地标建筑"},
    "自然风光": {"category": "自然风光"},
    "夜游": {"keyword": "夜游"},
    "非遗": {"keyword": "非遗"},
    "亲子": {"keyword": "亲子"},
    "美食": {"keyword": "美食"},
}


@dataclass(frozen=True)
class ProviderConfig:
    name: str
    api_key: str
    base_url: str
    vision_model: str
    text_model: str
    timeout: float


@dataclass(frozen=True)
class AIConfig:
    provider: ProviderConfig | None
    provider_requested: str
    provider_reason: str
    interests: tuple[str, ...]
    interest_queries: dict[str, dict[str, str]]
    max_interests: int
    max_pois: int
    max_hotels: int
    max_flights: int
    stops_per_day: int
    max_body_bytes: int
    max_image_bytes: int
    guide_timeout: float
    explore_timeout: float
    rate_limit_window: float
    rate_limit_requests: int
    flyai_bundle: str
    flyai_timeout: float
    flyai_cache_ttl: float


def _string(env: Mapping[str, str], key: str, default: str) -> str:
    value = env.get(key, "")
    value = value.strip() if isinstance(value, str) else ""
    return value or default


def _flyai_bundle(env: Mapping[str, str] | None = None) -> str:
    override = _string(os.environ if env is None else env, "FLYAI_BUNDLE", "")
    if override:
        return override
    if not DEFAULT_FLYAI_BUNDLE.is_file() and NPM_FLYAI_BUNDLE.is_file():
        return str(NPM_FLYAI_BUNDLE)
    return str(DEFAULT_FLYAI_BUNDLE)


def _float(env: Mapping[str, str], key: str, default: float) -> float:
    raw = _string(env, key, "")
    if not raw:
        return default
    try:
        return float(raw)
    except ValueError:
        log.warning("invalid %s=%r, fallback to %s", key, raw, default)
        return default


def _int(env: Mapping[str, str], key: str, default: int, minimum: int = 1) -> int:
    raw = _string(env, key, "")
    if not raw:
        return default
    try:
        return max(minimum, int(float(raw)))
    except ValueError:
        log.warning("invalid %s=%r, fallback to %s", key, raw, default)
        return default


def _provider_modules():
    """延迟导入 provider 模块：其常量是模型名/接入点的唯一定义处。

    延迟到调用时导入，避免 config 与 providers 在模块级互相导入。
    """
    if __package__:
        from .providers import ark, dashscope, moma, ollama
    else:  # 以顶层模块方式启动，如 uvicorn ai_service:app
        from providers import ark, dashscope, moma, ollama
    return {dashscope.NAME: dashscope, ark.NAME: ark, moma.NAME: moma, ollama.NAME: ollama}


def _provider_spec(name: str, env: Mapping[str, str]) -> ProviderConfig | None:
    module = _provider_modules()[name]
    api_key = _string(env, module.API_KEY_ENV, getattr(module, "DEFAULT_API_KEY", ""))
    if not api_key:
        return None
    return ProviderConfig(
        name=module.NAME,
        api_key=api_key,
        base_url=_string(env, module.BASE_ENV, module.BASE_URL),
        vision_model=_string(env, module.VISION_MODEL_ENV, module.VISION_MODEL),
        text_model=_string(env, module.TEXT_MODEL_ENV, module.TEXT_MODEL),
        timeout=_float(env, "AI_TIMEOUT", DEFAULT_TIMEOUT),
    )


def _select_provider(requested: str, env: Mapping[str, str]) -> tuple[ProviderConfig | None, str]:
    if requested == PROVIDER_NONE:
        return None, REASON_DISABLED

    if requested in (PROVIDER_DASHSCOPE, PROVIDER_ARK, PROVIDER_MOMA, PROVIDER_OLLAMA):
        spec = _provider_spec(requested, env)
        if spec is not None:
            return spec, REASON_OK
        return None, f"missing_key:{requested}"

    # auto：百炼 > 方舟 > MoMA；都没有则不可用。本地 Ollama 必须显式指定。
    for name in (PROVIDER_DASHSCOPE, PROVIDER_ARK, PROVIDER_MOMA):
        spec = _provider_spec(name, env)
        if spec is not None:
            return spec, REASON_OK
    return None, REASON_DISABLED


def load_config(env: Mapping[str, str] | None = None) -> AIConfig:
    source: Mapping[str, str] = os.environ if env is None else env

    requested = _string(source, "AI_PROVIDER", PROVIDER_AUTO).lower()
    if requested not in PROVIDER_CHOICES:
        log.warning("unknown AI_PROVIDER=%r, fallback to %s", requested, PROVIDER_AUTO)
        requested = PROVIDER_AUTO

    provider, reason = _select_provider(requested, source)

    return AIConfig(
        provider=provider,
        provider_requested=requested,
        provider_reason=reason,
        interests=INTERESTS,
        interest_queries={name: dict(spec) for name, spec in INTEREST_QUERIES.items()},
        max_interests=_int(source, "AI_MAX_INTERESTS", DEFAULT_MAX_INTERESTS),
        max_pois=_int(source, "AI_MAX_POIS", DEFAULT_MAX_POIS),
        max_hotels=_int(source, "AI_MAX_HOTELS", DEFAULT_MAX_HOTELS),
        max_flights=_int(source, "AI_MAX_FLIGHTS", DEFAULT_MAX_FLIGHTS),
        stops_per_day=_int(source, "AI_STOPS_PER_DAY", DEFAULT_STOPS_PER_DAY),
        max_body_bytes=_int(source, "AI_MAX_BODY_BYTES", DEFAULT_MAX_BODY_BYTES),
        max_image_bytes=_int(source, "AI_MAX_IMAGE_BYTES", DEFAULT_MAX_IMAGE_BYTES),
        guide_timeout=_float(source, "AI_GUIDE_TIMEOUT", DEFAULT_GUIDE_TIMEOUT),
        explore_timeout=_float(source, "AI_EXPLORE_TIMEOUT", DEFAULT_EXPLORE_TIMEOUT),
        rate_limit_window=_float(source, "AI_RATE_LIMIT_WINDOW", DEFAULT_RATE_LIMIT_WINDOW),
        rate_limit_requests=_int(source, "AI_RATE_LIMIT_REQUESTS", DEFAULT_RATE_LIMIT_REQUESTS),
        flyai_bundle=_flyai_bundle(source),
        flyai_timeout=_float(source, "FLYAI_TIMEOUT", DEFAULT_FLYAI_TIMEOUT),
        flyai_cache_ttl=_float(source, "FLYAI_CACHE_TTL", DEFAULT_FLYAI_CACHE_TTL),
    )
