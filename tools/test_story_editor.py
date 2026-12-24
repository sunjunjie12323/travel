"""Picture book continuity, validation, privacy and adaptive response limits."""

import asyncio
import json
from copy import deepcopy

import httpx
import pytest
from fastapi.testclient import TestClient

from web import guide_model, story_editor, story_service
from web.ai_service import create_app
from web.story_service import StoryError

scene = {"detail": "天色渐暗，灯沿着河岸亮起来。", "heading": "晚灯", "ratio": 1.3}
layout = {
    "text": "top",
    "edge": "wash",
    "align": "center",
    "span": 64,
    "offset": 4,
    "emphasis": 125,
}


def edition(count):
    return {
        "title": "追着灯走",
        "preface": "一点亮光就够了。",
        "cover": layout,
        "ink": "#235b4f",
        "mark": "水",
        "pages": [
            {
                "number": i + 1,
                "heading": "这一盏",
                "story": "灯落进了水里。",
                "aside": "波光",
                "layout": deepcopy(layout),
            }
            for i in range(count)
        ],
    }


class Writer:
    name = "guide_responses"

    def __init__(self):
        self.calls = []

    async def chat(self, messages, **kw):
        data = json.loads(messages[-1]["content"])
        self.calls.append((data, kw))
        return edition(len(data["顺序画面"]))

    async def aclose(self):
        pass


@pytest.mark.parametrize("count", [1, 4, 24])
def test_volume(count):
    model = Writer()
    result = asyncio.run(
        story_editor.edit(
            model,
            {
                "scenes": [{**scene, "private": "other", "image": "file:///local-only"}]
                * count,
                "note": "写成短笺",
                "rewrite": True,
            },
        )
    )
    assert len(result["pages"]) == count and len(model.calls) == 1
    data, params = model.calls[0]
    assert params["model"] == "gpt-6.3-astra" and params["thumbnails"] == ()
    assert params["max_tokens"] == 1050 + 350 * count
    assert data["创作心愿"] == "写成短笺" and "再版要求" in data
    assert "local-only" not in str(data) and "private" not in str(data)
    assert result["cover"]["emphasis"] == 125 and result["effort"] == "low"


def test_boundaries():
    model = Writer()
    for bad in (
        [],
        [scene] * 25,
        [{}],
        [None],
        [dict(scene, caption="data:image/jpeg;base64,YWFh")],
    ):
        with pytest.raises(ValueError):
            asyncio.run(story_editor.edit(model, {"scenes": bad}))
    assert not model.calls
    for bad in (edition(1), None, {}, {"pages": [{}]}):
        with pytest.raises(StoryError):
            story_editor.publish(bad, 2)
    value = edition(2)
    value["pages"][1]["number"] = 1
    with pytest.raises(StoryError):
        story_editor.publish(value, 2)
    value = edition(2)
    value["pages"][0]["story"] = "长" * 111
    with pytest.raises(StoryError):
        story_editor.publish(value, 2)
    value = edition(2)
    value["pages"][0]["layout"].update(
        inset=600, span=-1, edge="invalid", align="weird"
    )
    clean = story_editor.publish(value, 2)["pages"][0]["layout"]
    assert clean["span"] == 60 and clean["inset"] == 6 and "edge" not in clean


def test_explicit_thumbnails_only():
    model = Writer()
    req = {
        "stage": "edition",
        "scenes": [{"caption": "岸边", "ratio": 0.7}],
        "thumbnails": ["data:image/jpeg;base64,YWJj"],
    }
    with TestClient(create_app(services={"conversation": model})) as c:
        for bad in (
            req,
            {
                **req,
                "shareThumbnails": True,
                "thumbnails": ["https://invalid.invalid/img"],
            },
            {**req, "shareThumbnails": True, "scenes": [scene, scene]},
        ):
            assert c.post("/storybook", json=bad).status_code == 400
        assert not model.calls
        result = c.post("/storybook", json={**req, "shareThumbnails": True})
        assert result.status_code == 200
        assert "data:image" not in result.text and "sourceId" not in result.text
        assert model.calls[0][1]["thumbnails"] == req["thumbnails"]


def test_local_low_memory():
    requests = []

    def handle(req):
        data = json.loads(req.content)
        requests.append(data["options"])
        if len(requests) == 1:
            return httpx.Response(500)
        return httpx.Response(
            200,
            json={
                "message": {
                    "content": json.dumps({"title": "小山", "preface": "小山很小。"})
                }
            },
        )

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as c:
            return await story_service.generate(c, "短笺", story_service.COVER)

    assert asyncio.run(run())["title"] == "小山"
    assert len(requests) == 2 and requests[1]["num_gpu"] == 0


def test_model_accepts_only_opt_in_image_parts(monkeypatch):
    monkeypatch.setattr(guide_model, "read_key", lambda: "test-only")
    img = "data:image/jpeg;base64,YWJj"

    def handler(req):
        payload = json.loads(req.content)
        assert payload["reasoning"]["effort"] == "low" and payload["store"] is False
        assert payload["input"][-1]["content"][-1] == {
            "type": "input_image",
            "image_url": img,
        }
        return httpx.Response(
            200,
            json={
                "model": guide_model.MODEL,
                "status": "completed",
                "reasoning": {"effort": "low"},
                "output": [
                    {
                        "type": "message",
                        "content": [
                            {"type": "output_text", "text": json.dumps(edition(1))}
                        ],
                    }
                ],
            },
        )

    async def run():
        m = guide_model.GuideModel()
        m._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            return await story_editor.edit(m, {"scenes": [scene]}, [img])
        finally:
            await m.aclose()

    assert asyncio.run(run())["pages"][0]["story"] == "灯落进了水里。"
