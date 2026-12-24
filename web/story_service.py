"""Read selected frames with the local vision model. No provider or cloud fallback."""

from __future__ import annotations

import json
import re
from pathlib import Path

import httpx

SPEC = json.loads(
    (Path(__file__).parent / "journal/story-model.json").read_text("utf-8")
)
MODEL = SPEC["model"]
URL = "http://127.0.0.1:11434/api/chat"
PAGE = SPEC["page"]
COVER = SPEC["cover"]
ATMOSPHERES = PAGE["palette"]["enum"]


class StoryError(Exception):
    pass


def cover_title(value):
    raw = re.split("[：:]", short(value, 90).strip("《》"))[0].strip()
    pair = re.fullmatch(r"([^与\s]+)与\S+\s+([^与\s]+)与\S+", raw)
    return (pair[1] + "与" + pair[2] if pair else raw)[:18]


def sentence(value, limit):
    s = short(value, 500)
    s = re.sub(r"，这是一段(?:美丽的旅程|美好的时光)", "", s)
    s = re.sub(r"(^|[。！？])我注意到", r"\1", s)
    s = re.sub(r"，(?:仿佛在诉说|形成了一幅美丽的画面)[^。！？]*([。！？])", r"\1", s)
    if len(s) <= limit:
        return s
    head = re.sub(r"[^。！？]*$", "", s[:limit])
    return head or s[: limit - 1].rstrip("，、") + "…"


def short(value, length):
    if not isinstance(value, str):
        return ""
    return re.sub(r"\s+", " ", value).strip()[:length]


async def generate(client, prompt, fields, image=None, retry=False):
    message = {"role": "user", "content": prompt}
    if image:
        message["images"] = [image.split(",", 1)[1]]
    body = {
        "model": MODEL,
        "stream": False,
        "messages": [message],
        "format": {"type": "object", "properties": fields, "required": list(fields)},
        "options": {**SPEC["options"], "seed": 4173, "temperature": 0.13}
        if retry
        else SPEC["options"],
        "keep_alive": "5m",
    }
    try:
        response = await client.post(URL, json=body)
        if response.status_code >= 500 and "num_gpu" not in body["options"]:
            body["options"] = {**body["options"], "num_gpu": 0}
            response = await client.post(URL, json=body)
        response.raise_for_status()
        obj = json.loads(response.json()["message"]["content"])
        if not isinstance(obj, dict) or not all(short(obj.get(k), 200) for k in fields):
            raise ValueError
        return obj
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPStatusError) as exc:
        raise StoryError(
            "书屋的看图模型暂不可用，请检查 Ollama 和 qwen2.5vl:3b 后重试。"
        ) from exc
    except (ValueError, KeyError, TypeError, httpx.HTTPError) as exc:
        if not retry and not isinstance(exc, httpx.HTTPError):
            return await generate(
                client, prompt + " 每个字段只写一句短句。", fields, image, True
            )
        raise StoryError("这次没有生成完整的故事，请重试。") from exc


async def compose(payload, normalize):
    frames = payload.get("photos")
    if (
        not isinstance(frames, list)
        or not 1 <= len(frames) <= 3
        or not all(isinstance(s, dict) for s in frames)
    ):
        raise ValueError("每次需要一至三张照片")
    images = [normalize(s.get("image")) for s in frames]
    previous = payload.get("previous", [])
    if not isinstance(previous, list) or len(previous) + len(frames) > 24:
        raise ValueError("每本绘本最多收录 24 张照片")
    summary = [short(s, 48) for s in previous]
    note = short(payload.get("note"), 160)
    pages = []
    async with httpx.AsyncClient(timeout=95, trust_env=False) as client:
        for frame, img in zip(frames, images):
            prompt = SPEC["pagePrompt"] + json.dumps(
                {
                    "我的补充": note,
                    "照片备注": short(frame.get("caption"), 130),
                    "此前章节": summary[-3:],
                },
                ensure_ascii=False,
            )
            item = await generate(client, prompt, PAGE, img)
            story = sentence(item["story"], 85)
            page = {
                "detail": short(item.get("detail"), 65),
                "heading": short(item["heading"], 15),
                "story": story,
                "palette": item["palette"]
                if item["palette"] in ATMOSPHERES
                else "日光",
                "focus": item["focus"] if item["focus"] in ("左", "中", "右") else "中",
                "brush": item["brush"]
                if item["brush"] in PAGE["brush"]["enum"]
                else "静物",
            }
            pages.append(page)
            summary.append(page["heading"] + " " + story[:30])
        result = {"pages": pages}
        if payload.get("last") is True:
            prompt = SPEC["coverPrompt"] + json.dumps(
                {"开篇": summary[0], "中间章节": summary[1:-1], "末页": summary[-1]},
                ensure_ascii=False,
            )
            cover = await generate(client, prompt, COVER)
            result.update(
                title=cover_title(cover["title"]),
                preface=sentence(cover["preface"], 80),
            )
    return result
