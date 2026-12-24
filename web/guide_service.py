"""讲解领域服务：prompt、JSON 模式调用、guide schema 归一化与来源策略。

模型传输由注入的 `ModelProvider` 负责；本模块不读环境变量、不关心 HTTP。
"""
from __future__ import annotations

import logging
from typing import Any

try:
    from .providers import ModelProvider, ProviderError
except ImportError:  # 以顶层模块方式启动，如 uvicorn ai_service:app
    from providers import ModelProvider, ProviderError  # type: ignore[no-redef]

log = logging.getLogger(__name__)

# 来源策略：模型只能引用白名单来源；未标注或非 https URL 一律不带链接。
SOURCE_POLICY = {
    "whitelist": frozenset({"维基百科", "百度百科", "官方文旅", "博物馆官网", "飞猪旅行", "未标注"}),
    "unknown": "未标注",
    "url_prefix": "https://",
}

DEFAULT_TITLE = "未识别的旅途一景"

# 实测：12 个 POI、3 天行程在 800 token 下偶发被 finish_reason=length 截断，1600 token 稳定。
PLAN_MAX_TOKENS = 1600
# 截断导致的非法 JSON 多为格式抖动，同参数重试一次即可恢复；其余错误码重试只会白等。
PLAN_INVALID_JSON_RETRIES = 1


def _local_image(data_url: str, max_side: int = 512) -> str:
    """本地小模型的视觉编码成本随像素增长；超过 512 的长边先降采样再送模型。"""
    try:
        import base64
        import io

        from PIL import Image

        _, encoded = data_url.split(",", 1)
        image = Image.open(io.BytesIO(base64.b64decode(encoded))).convert("RGB")
        image.thumbnail((max_side, max_side))
        out = io.BytesIO()
        image.save(out, "JPEG", quality=85)
        return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode()
    except Exception:
        return data_url


# ---------------------------------------------------------------- 归一化工具


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return str(value)
    return ""


def _as_text_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [item for item in (_text(entry).strip() for entry in value) if item]


def _confidence(value: Any) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    if number != number:  # NaN
        return 0.0
    return max(0.0, min(1.0, number))


def _normalize_source(raw: Any) -> dict:
    if isinstance(raw, str):
        raw = {"name": raw}
    if not isinstance(raw, dict):
        raw = {}
    name = _text(raw.get("name")).strip()
    url = _text(raw.get("url")).strip()
    whitelist = SOURCE_POLICY["whitelist"]
    unknown = SOURCE_POLICY["unknown"]
    if name not in whitelist:
        return {"name": unknown, "url": ""}
    if name == unknown or not url.startswith(SOURCE_POLICY["url_prefix"]):
        url = ""
    return {"name": name, "url": url}


def _normalize_notes(raw: Any) -> list[dict]:
    if not isinstance(raw, list):
        return []
    notes: list[dict] = []
    for item in raw:
        if isinstance(item, str):
            text, source = item, None
        elif isinstance(item, dict):
            text, source = item.get("text"), item.get("source")
        else:
            continue
        text = _text(text).strip()
        if not text:
            continue
        notes.append({"text": text, "source": _normalize_source(source)})
    return notes


def _normalize_guide(payload: dict) -> dict:
    raw_versions = payload.get("versions")
    raw_versions = raw_versions if isinstance(raw_versions, dict) else {}

    versions = {key: _text(raw_versions.get(key)).strip() for key in ("child", "pro", "story")}
    summary = _text(payload.get("summary")).strip()
    if not versions["pro"]:
        versions["pro"] = summary
    if not summary:
        summary = versions["pro"][:80]
    for key in versions:
        if not versions[key]:
            versions[key] = summary

    raw_place = payload.get("place")
    raw_place = raw_place if isinstance(raw_place, dict) else {}
    place = {key: _text(raw_place.get(key)).strip() for key in ("name", "city", "province", "country")}

    return {
        "title": _text(payload.get("title")).strip() or DEFAULT_TITLE,
        "place": place,
        "summary": summary,
        "confidence": _confidence(payload.get("confidence")),
        "facts": _normalize_notes(payload.get("facts")),
        "legends": _normalize_notes(payload.get("legends")),
        "versions": versions,
        "questions": _as_text_list(payload.get("questions")),
        "spoken": _text(payload.get("spoken")).strip() or versions["pro"],
    }


def _normalize_plan(payload: dict, city: str) -> dict:
    raw_days = payload.get("days")
    if not isinstance(raw_days, list):
        raise ProviderError("ai_invalid_json", 422, "AI 行程缺少天数")

    days: list[dict] = []
    for raw_day in raw_days:
        if not isinstance(raw_day, dict):
            continue
        stops: list[dict] = []
        raw_stops = raw_day.get("stops")
        for raw_stop in raw_stops if isinstance(raw_stops, list) else []:
            if not isinstance(raw_stop, dict):
                continue
            name = _text(raw_stop.get("name")).strip()
            if not name:
                continue
            stops.append(
                {
                    "name": name,
                    "time": _text(raw_stop.get("time")).strip(),
                    "note": _text(raw_stop.get("note")).strip(),
                    "poiId": _text(raw_stop.get("poiId")).strip(),
                }
            )
        days.append(
            {
                "date": _text(raw_day.get("date")).strip(),
                "theme": _text(raw_day.get("theme")).strip(),
                "stops": stops,
            }
        )

    if not days:
        raise ProviderError("ai_invalid_json", 422, "AI 行程没有任何一天")

    return {
        "title": _text(payload.get("title")).strip() or f"{city}行程",
        "summary": _text(payload.get("summary")).strip(),
        "days": days,
    }


# ---------------------------------------------------------------- 提示词


def _source_names() -> str:
    return "、".join(sorted(SOURCE_POLICY["whitelist"] - {SOURCE_POLICY["unknown"]}))


def _vision_prompt(hint: dict, compact: bool = False) -> str:
    city = _text(hint.get("city")).strip()
    place = _text(hint.get("place")).strip()
    context = ""
    if city or place:
        context = f"用户提供的线索：城市={city or '未知'}，地点={place or '未知'}。\n"
    unknown = SOURCE_POLICY["unknown"]
    if compact:
        return (
            "你是旅行绘本的 AI 私人讲解员。识别图片中的地点、建筑、文物或美食，"
            "用简体中文只输出一个 JSON 对象，不要输出 JSON 之外的文字。\n"
            f"{context}"
            "JSON 键：title（不超过 20 字）、place{name,city,province,country}、"
            "summary（一句话）、confidence（0 到 1）、"
            f"facts（2 条史实，每项 {{text, source:{{name, url}}}}，source.name 只能取 {_source_names()}；"
            f"无法核实用「{unknown}」且 url 为空）、"
            "legends（1-2 条传说，结构同 facts，必须与史实分开）。"
            "source.url 只允许 https:// 链接。"
        )
    return (
        "你是旅行绘本的 AI 私人讲解员。请识别图片中的地点、建筑、文物或美食，"
        "用简体中文输出一个 JSON 对象，不要输出任何 JSON 之外的文字。\n"
        f"{context}"
        "JSON 必须包含这些键：\n"
        "- title：讲解标题，不超过 20 字\n"
        "- place：{name, city, province, country}，无法确定时填空字符串\n"
        "- summary：一句话概述\n"
        "- confidence：0 到 1 之间的识别置信度\n"
        f"- facts：史实数组，每项 {{text, source:{{name, url}}}}，source.name 只能取 {_source_names()}；"
        f"无法核实来源时用「{unknown}」并把 url 置为空字符串，不要编造来源\n"
        "- legends：传说与民间故事数组，结构同 facts，必须与史实分开\n"
        "- versions：{child, pro, story}，分别是儿童版、专业版、故事版正文，各 80-200 字\n"
        "- questions：3 个用户可能追问的问题，字符串数组\n"
        "- spoken：适合语音朗读的一段话\n"
        "source.url 只允许 https:// 链接。"
    )


def _caption_prompt() -> str:
    return (
        "请用一句简体中文描述这张图片中的主要地点、建筑、山水、食物或人物，"
        "不要解释，不要输出 JSON。"
    )


def _caption_guide_prompt(caption: str, hint: dict) -> str:
    city = _text(hint.get("city")).strip()
    place = _text(hint.get("place")).strip()
    unknown = SOURCE_POLICY["unknown"]
    return (
        "你是旅行绘本的 AI 私人讲解员。根据图片描述与线索，用简体中文输出一个 JSON 对象，"
        "不要输出 JSON 之外的文字。\n"
        f"图片描述：{caption}\n"
        f"用户线索：城市={city or '未知'}，地点={place or '未知'}。\n"
        "JSON 键：title（不超过 20 字）、place{name,city,province,country}、"
        "summary（一句话）、confidence（0 到 1）、"
        f"facts（2 条史实，每项 {{text, source:{{name, url}}}}，source.name 只能取 {_source_names()}；"
        f"无法核实用「{unknown}」且 url 为空）、"
        "legends（1-2 条传说，结构同 facts，必须与史实分开）。"
        "source.url 只允许 https:// 链接。"
    )


def _guide_context(guide: dict) -> str:
    source = guide if isinstance(guide, dict) else {}
    place = source.get("place")
    place = place if isinstance(place, dict) else {}
    versions = source.get("versions")
    versions = versions if isinstance(versions, dict) else {}
    place_text = " ".join(
        _text(place.get(key)).strip() for key in ("country", "province", "city", "name")
    ).strip()

    def notes_text(items: Any) -> str:
        lines = [item["text"][:200] for item in _normalize_notes(items)[:6]]
        return "\n".join(f"- {line}" for line in lines) or "- 无"

    return "\n".join(
        [
            f"标题：{_text(source.get('title')).strip()}",
            f"地点：{place_text or '未知'}",
            f"概述：{_text(source.get('summary')).strip()[:200]}",
            "史实：",
            notes_text(source.get("facts")),
            "传说：",
            notes_text(source.get("legends")),
            f"专业版正文：{_text(versions.get('pro')).strip()[:600]}",
        ]
    )


_FOLLOWUP_SYSTEM = (
    "你是旅行绘本的 AI 私人讲解员，正在回答用户对一段讲解的追问。"
    "只输出一个 JSON 对象，键为：answer（简体中文回答）、"
    "facts（新增史实数组，每项 {text, source:{name, url}}）、"
    "legends（新增传说数组，结构同 facts）、sources（引用来源数组，结构同 source）。"
    "史实与传说必须分开，无法核实来源时用「未标注」且 url 为空，不要编造来源；"
    "source.url 只允许 https:// 链接。"
)


def _history_messages(history: Any) -> list[dict]:
    messages: list[dict] = []
    for item in history or []:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        if role not in ("user", "assistant"):
            continue
        content = _text(item.get("content")).strip()
        if not content:
            continue
        messages.append({"role": role, "content": content})
    return messages


def _plan_prompt(city: str, days: int, interests: list[str], pois: list[dict], notes: str) -> str:
    lines = []
    for index, poi in enumerate(pois, start=1):
        if not isinstance(poi, dict):
            continue
        lines.append(
            f"{index}. poiId={_text(poi.get('id')).strip()} 名称={_text(poi.get('name')).strip()}"
            f" 类型={_text(poi.get('category')).strip()}"
            f" 地址={_text(poi.get('address')).strip()}"
        )
    interests_text = "、".join(item for item in interests if _text(item).strip()) or "无特别偏好"
    return (
        "你是行程规划师。请把候选景点串成主题路线，用简体中文输出一个 JSON 对象，"
        "不要输出任何 JSON 之外的文字。\n"
        f"城市：{city}\n天数：{days}\n兴趣：{interests_text}\n备注：{notes or '无'}\n"
        "候选景点：\n"
        + ("\n".join(lines) if lines else "无")
        + "\nJSON 必须包含这些键：title（行程标题）、summary（一句话说明）、"
        "days（数组，每项 {date, theme, stops}）。"
        "stops 每项 {name, time, note, poiId}，name 与 poiId 只能来自上面的候选景点，"
        "每天 2-4 站，theme 概括当天主题。"
    )


# ---------------------------------------------------------------- 服务


class GuideService:
    def __init__(self, provider: ModelProvider | None) -> None:
        self._provider = provider

    @property
    def configured(self) -> bool:
        return self._provider is not None

    def _require(self) -> ModelProvider:
        provider = self._provider
        if provider is None:
            raise ProviderError("ai_not_configured", 503, "AI 导游未配置")
        return provider

    async def _caption(self, image_data_url: str) -> str:
        provider = self._require()
        image_data_url = _local_image(image_data_url)
        messages = [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": _caption_prompt()},
                    {"type": "image_url", "image_url": {"url": image_data_url}},
                ],
            }
        ]
        text = await provider.chat_text(
            messages,
            model=provider.vision_model,
            temperature=0.1,
            max_tokens=160,
        )
        text = _text(text).strip()
        if not text:
            raise ProviderError("ai_invalid_json", 422, "图片描述为空")
        return text[:600]

    async def _build_from_caption(self, caption: str, hint: dict) -> dict:
        provider = self._require()
        messages = [{"role": "user", "content": _caption_guide_prompt(caption, hint)}]
        payload = await provider.chat(
            messages,
            model=provider.text_model,
            temperature=0.3,
            json_mode=True,
            max_tokens=700,
        )
        return _normalize_guide(payload)

    async def build(self, image_data_url: str, hint: dict) -> dict:
        provider = self._require()
        hint = hint if isinstance(hint, dict) else {}
        if provider.name == "ollama":
            caption = await self._caption(image_data_url)
            return await self._build_from_caption(caption, hint)
        messages = [
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": _vision_prompt(hint),
                    },
                    {"type": "image_url", "image_url": {"url": image_data_url}},
                ],
            }
        ]
        payload = await provider.chat(
            messages,
            model=provider.vision_model,
            temperature=0.3,
            json_mode=True,
            max_tokens=1600,
        )
        return _normalize_guide(payload)

    async def followup(self, guide: dict, question: str, history: list[dict]) -> dict:
        asked = _text(question).strip()
        if not asked:
            raise ValueError("empty question")

        provider = self._require()
        messages = [{"role": "system", "content": _FOLLOWUP_SYSTEM}]
        messages.extend(_history_messages(history))
        messages.append(
            {
                "role": "user",
                "content": f"讲解资料：\n{_guide_context(guide)}\n\n用户追问：{asked}\n只输出 JSON 对象。",
            }
        )
        payload = await provider.chat(
            messages,
            model=provider.text_model,
            temperature=0.4,
            json_mode=True,
            max_tokens=700,
        )

        answer = _text(payload.get("answer")).strip()
        if not answer:
            raise ProviderError("ai_invalid_json", 422, "AI 回答缺少正文")

        raw_sources = payload.get("sources")
        sources = [_normalize_source(item) for item in raw_sources] if isinstance(raw_sources, list) else []
        return {
            "answer": answer,
            "facts": _normalize_notes(payload.get("facts")),
            "legends": _normalize_notes(payload.get("legends")),
            "sources": sources,
        }

    async def plan(self, payload: dict) -> dict | None:
        """模型行程编排；未配置、超时或 JSON 非法一律返回 None，由调用方走规则编排。"""
        provider = self._provider
        if provider is None:
            return None

        data = payload if isinstance(payload, dict) else {}
        city = _text(data.get("city")).strip()
        try:
            days = int(data.get("days") or 1)
        except (TypeError, ValueError):
            days = 1
        days = max(1, days)
        interests = _as_text_list(data.get("interests"))
        raw_pois = data.get("pois")
        pois = [item for item in raw_pois if isinstance(item, dict)] if isinstance(raw_pois, list) else []
        notes = _text(data.get("notes")).strip()

        messages = [{"role": "user", "content": _plan_prompt(city, days, interests, pois, notes)}]
        attempts = 1 + PLAN_INVALID_JSON_RETRIES
        for attempt in range(1, attempts + 1):
            try:
                parsed = await provider.chat(
                    messages,
                    model=provider.text_model,
                    temperature=0.4,
                    json_mode=True,
                    max_tokens=PLAN_MAX_TOKENS,
                )
                return _normalize_plan(parsed, city)
            except ProviderError as exc:
                log.warning("ai plan unavailable code=%s attempt=%s", exc.code, attempt)
                if exc.code != "ai_invalid_json":
                    return None
            except Exception:  # 规划失败一律降级到规则编排
                log.exception("ai plan failed")
                return None
        return None