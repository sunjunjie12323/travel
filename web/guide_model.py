"""Responses adapter for trip planning and illustrated books."""

from __future__ import annotations

import asyncio
import json
import re
import ssl

import httpx

if __package__:
    from .guide_credentials import BASE, read_key
    from .providers import ProviderError
else:
    from guide_credentials import BASE, read_key
    from providers import ProviderError

MODEL = "gpt-6.3-astra"
EFFORT = "low"


def limits(message, plan, advice):
    if advice and advice.get("explain"):
        return 720, 4
    if re.search(r"讲讲|介绍|怎么走|为什么|怎么坐|多久", message) and not re.search(
        "规划|安排|路线", message
    ):
        return 850, 4
    match = re.search(
        r"(?<!第)(\d{1,2}|[一二两三四五六七八九十])\s*(?:天|日游)", message
    )
    n = (
        int(match[1])
        if match and match[1].isdigit()
        else "零一二三四五六七八九十".index(match[1].replace("两", "二"))
        if match
        else 0
    )
    if plan and re.search("第.{1,3}天|当天|这一站|只改", message):
        return 1450, 6
    count = min(
        31,
        max(
            n,
            plan.get("count", 0) or 2,
            advice.get("daysCount", 0) if type(advice.get("daysCount")) is int else 0,
        ),
    )
    return min(12000, 1150 + 450 * count), 6 if count < 4 else 10


def _sanitize(content):
    # The travel planner does not need booking credentials, document numbers or media URLs.
    redacted = re.sub(
        r"(?i)sk-[a-z0-9_-]{12,}|Bearer\s+\S+|https?://[^\s\"，。]+|data:image/[^\s\"]+",
        "[已隐去]",
        content,
    )
    return re.sub(r"(?<!\d)(?:\d{17}[\dXx]|1[3-9]\d{9})(?!\d)", "[已隐去]", redacted)


class GuideModel:
    name = "guide_responses"
    base_url = BASE
    text_model = MODEL

    def __init__(self):
        self._client = None
        self._slots = asyncio.Semaphore(2)

    async def aclose(self):
        if self._client:
            await self._client.aclose()
            self._client = None

    async def chat(
        self,
        messages,
        *,
        model,
        temperature,
        json_mode,
        max_tokens=1500,
        deadline=52,
        thumbnails=(),
    ):
        try:
            value = read_key()
        except OSError:
            value = ""
        if not value:
            raise ProviderError("ai_not_configured", 503, "导游密钥尚未配置")
        if not self._client:
            tls = ssl.create_default_context()
            # Use the TLS version accepted by this gateway. Keep hostname and chain verification.
            tls.maximum_version = ssl.TLSVersion.TLSv1_2
            self._client = httpx.AsyncClient(
                verify=tls,
                trust_env=False,
                follow_redirects=False,
                timeout=httpx.Timeout(45, connect=7),
                limits=httpx.Limits(max_connections=2, max_keepalive_connections=0),
            )
        args = {
            "model": MODEL,
            "input": [
                {"role": item["role"], "content": _sanitize(item["content"])}
                for item in messages
            ],
            "store": False,
            "reasoning": {"effort": EFFORT},
            "max_output_tokens": max_tokens,
        }
        if thumbnails:
            # Only the explicit picture-book request can carry normalized, local data URIs.
            last = args["input"][-1]
            last["content"] = [{"type": "input_text", "text": last["content"]}]
            for number, data in enumerate(thumbnails, 1):
                if not data.startswith("data:image/jpeg;base64,"):
                    raise ProviderError("bad_request", 400, "绘本缩略图格式无效")
                last["content"].extend(
                    [
                        {"type": "input_text", "text": f"第{number}页"},
                        {"type": "input_image", "image_url": data},
                    ]
                )
        headers = {
            "Authorization": "Bearer " + value,
            "x-openai-actor-authorization": "local-image-extension",
        }
        try:
            async with asyncio.timeout(deadline), self._slots:
                for attempt in range(2):
                    try:
                        response = await self._client.post(
                            BASE + "/responses",
                            json=args,
                            headers=headers,
                            timeout=httpx.Timeout(deadline - 5, connect=7),
                        )
                        break
                    except httpx.ConnectError:
                        if attempt:
                            raise
                        await asyncio.sleep(0.25)
            if response.status_code != 200:
                raise ProviderError(
                    "ai_upstream_error",
                    502,
                    f"模型服务暂不可用 HTTP {response.status_code}",
                )
            payload = response.json()
            if (
                payload.get("model") != MODEL
                or payload.get("status") != "completed"
                or (payload.get("reasoning") or {}).get("effort") != EFFORT
            ):
                raise ProviderError(
                    "ai_upstream_error", 502, "导游响应未满足模型和推理设置"
                )
            text = "".join(
                part["text"]
                for out in payload["output"]
                if out.get("type") == "message"
                for part in out.get("content", [])
                if part.get("type") == "output_text"
            )
            decoded = json.loads(
                re.sub(
                    r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.IGNORECASE
                )
            )
            if not isinstance(decoded, dict):
                raise TypeError
            return decoded
        except (TimeoutError, httpx.HTTPError) as exc:
            raise ProviderError("ai_upstream_error", 502, "连接导游模型失败") from exc
        except (TypeError, ValueError, KeyError, AttributeError) as exc:
            raise ProviderError("ai_invalid_json", 422, "导游未返回可用的行程") from exc
