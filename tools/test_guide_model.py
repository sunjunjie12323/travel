"""Offline tests for the public guide and price provider limits."""

import asyncio
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from web import guide_model, travel_chat, travel_offers
from web.flyai_client import FlyAIClient, FlyAIConfig, FlyAIError
from web.providers import ProviderError


def test_budget_and_sanitizer():
    limits = guide_model.limits
    assert (
        limits("改成卧铺", {}, {"explain": True})
        < limits("上海两天", {}, {})
        < limits("玩七天", {}, {})
    )
    assert limits("第二天晚点出门", {"count": 8}, {})[0] < limits("上海八天", {}, {})[0]
    assert limits("玩31天", {}, {})[0] <= 12000
    assert (
        guide_model._sanitize("到北京 https://site.example/1 13800000000").strip()
        == "到北京 [已隐去] [已隐去]"
    )


@pytest.mark.parametrize("effort", ["low", "medium"])
def test_guide_wire_contract(monkeypatch, effort):
    monkeypatch.setattr(guide_model, "read_key", lambda: "unit-test-only")

    def handler(req):
        assert str(req.url) == "https://ai.724codes.com/v1/responses"
        assert req.headers["authorization"] == "Bearer unit-test-only"
        body = json.loads(req.content)
        assert (body["model"], body["reasoning"], body["store"]) == (
            "gpt-6.3-astra",
            {"effort": "low"},
            False,
        )
        assert "unit-test-only" not in req.content.decode()
        assert "13800000000" not in req.content.decode()
        assert len(body["input"]) == 6
        reply = {
            "plan": {"city": "北京"},
            "answer": "已经订好 280元的酒店",
            "choice": {"transport": "G123 次有余票", "stay": "优先住在前门附近。"},
        }
        return httpx.Response(
            200,
            json={
                "status": "completed",
                "model": body["model"],
                "reasoning": {"effort": effort},
                "output": [
                    {
                        "type": "message",
                        "content": [{"type": "output_text", "text": json.dumps(reply)}],
                    }
                ],
            },
        )

    async def check():
        provider = guide_model.GuideModel()
        provider._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            data = {
                "message": "我想住舒服一些，13800000000",
                "advice": {"explain": True, "city": "北京"},
            }
            return await travel_chat.respond(
                provider, data, [{"role": "user", "content": "北京"}] * 12, "2026-12-22"
            )
        finally:
            await provider.aclose()

    if effort == "low":
        result = asyncio.run(check())
        assert result["model"] == "gpt-6.3-astra" and not result["local"]
        assert result["plan"] is None and "280" not in result["answer"]
        assert result["choice"] == {"stay": "优先住在前门附近。"}
    else:
        with pytest.raises(ProviderError):
            asyncio.run(check())


def test_guide_fallback_direction(monkeypatch):
    monkeypatch.setattr(guide_model, "read_key", lambda: "")

    async def generate(*args, **kwargs):
        assert kwargs["confirmed"]["city"] == "北京"
        return {
            "answer": "已安排",
            "plan": {
                "city": "北京",
                "origin": "错误",
                "days": [{"day": 1, "stops": [["15:30", "天坛公园"]]}],
            },
        }

    monkeypatch.setattr(travel_chat.local_travel, "reply", generate)
    data = {
        "message": "北京游玩1天，我从贵阳出发",
        "advice": {"city": "北京", "origin": "贵阳", "daysCount": 1},
    }
    r = asyncio.run(
        travel_chat.respond(guide_model.GuideModel(), data, [], "2026-12-22")
    )
    assert r["local"] and "model" not in r and r["plan"]["origin"] == "贵阳"
    assert "startDate" not in r["plan"]


def test_quote_breaker(monkeypatch):
    client = FlyAIClient(FlyAIConfig("unused", 1, 0))
    calls = []

    def reject(command, args):
        calls.append(command)
        raise FlyAIError("flyai_restricted", 451)

    monkeypatch.setattr(client, "_exec_cli", reject)
    now = datetime.now(timezone(timedelta(hours=8)))
    body = {"message": "明天从上海去杭州玩三天"}
    r = asyncio.run(travel_offers.search({**body, "advise": True}, client, now))
    assert all(g["restricted"] for g in r["groups"].values())
    assert r["advice"]["ride"] is None and r["advice"]["stay"] is None
    asyncio.run(travel_offers.search(body, client, now))
    assert len(calls) == 1
    client._restricted_until = 0
    asyncio.run(travel_offers.search(body, client, now))
    assert len(calls) == 2


def test_live_quote_cache(monkeypatch):
    client = FlyAIClient(FlyAIConfig("unused", 1, 0))
    calls = []

    def fetch(command, args):
        calls.append(command)
        return 0, b'{"data":{"itemList":[{"price":20}]}}', 0.03

    monkeypatch.setattr(client, "_exec_cli", fetch)

    async def run():
        return await asyncio.gather(
            *(client.search_live("train", ["a", "b"]) for _ in range(4))
        )

    results = asyncio.run(run())
    results[0][0]["price"] = 2000
    latest = asyncio.run(client.search_live("train", ["a", "b"]))
    assert len(calls) == 1 and latest[0]["price"] == 20
    assert latest.checked_at == results[0].checked_at
    asyncio.run(client.search_live("train", ["b", "a"]))
    assert len(calls) == 2
