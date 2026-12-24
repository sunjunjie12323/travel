import asyncio
from datetime import datetime, timedelta

import pytest

from web.flyai_client import FlyAIError
from web.travel_offers import CST, arguments, booking_link, normalize, parse, search

NOW = datetime(2026, 12, 23, 8, 15, tzinfo=CST)
TODAY = NOW.date()


def test_conversation():
    q, ask = parse({"message": "帮我查高铁和飞机，住两晚，酒店每晚300以内"}, TODAY)
    assert ask and q["kinds"] == ["train", "flight", "hotel"]
    q, ask = parse({"message": "成都到贵阳", "query": q}, TODAY)
    assert "哪天" in ask and q["origin"] == "成都" and q["city"] == "贵阳"
    q, ask = parse({"message": "明天", "query": q}, TODAY)
    assert not ask and q["date"] == "2026-12-24" and q["maxPrice"] == 300
    assert "2026-12-26" in arguments("hotel", q)
    train, ask = parse({"message": "只看上午的高铁，二等座", "query": q}, TODAY)
    assert not ask and train["period"] == "上午" and train["seat"] == "二等座"
    assert train["kinds"] == ["train"] and train["date"] == q["date"]
    back, ask = parse({"message": "查返程列车", "query": train}, TODAY)
    assert ask and back["origin"] == "贵阳" and not back["date"]
    again, ask = parse({"message": "下周五", "query": back}, TODAY)
    assert not ask and again["date"] == "2027-01-01"


def test_hotel():
    station, ask = parse({"message": "我在贵阳北站附近，帮我找明天的酒店"}, TODAY)
    assert not ask and station["area"] == "贵阳北站" and station["city"] == "贵阳"
    q, ask = parse(
        {"message": "明天住杭州西湖附近的酒店，后天退房，每晚不超过400"}, TODAY
    )
    assert not ask and q["area"] == "西湖" and q["nights"] == 1
    assert "--origin" not in arguments("hotel", q)
    assert normalize("hotel", {"name": "酒店", "price": "¥401"}, q) is None
    assert normalize("hotel", {"name": "酒店", "price": "¥345.50"}, q)["price"] == 345.5
    assert parse({"message": "查上海酒店，2月31日"}, TODAY)[1]
    assert parse({"message": "2026-12-19成都到重庆列车"}, TODAY)[1]
    assert parse(
        {
            "message": "火车票",
            "query": {"date": str(TODAY), "origin": "--seat", "city": "上海"},
        },
        TODAY,
    )[1]


def test_booking_links():
    good = "https://router.feizhu.com/booking?from=hotel&order=0"
    assert booking_link(good) == good
    for url in [
        "javascript:alert(1)",
        "https://evilfliggy.com/a",
        "https://fliggy.com@invalid.test",
        "http://feizhu.com/path",
        "https://example.com",
    ]:
        assert not booking_link(url)


def test_train_direction_and_shortlist():
    q, ask = parse({"message": "明天去杭州，从上海出发查车票"}, TODAY)
    assert not ask and q["origin"] == "上海" and q["city"] == "杭州"
    assert q["kinds"] == ["train"]
    fast, ask = parse({"message": "只看高铁", "query": q}, TODAY)
    assert not ask and "二等座,一等座,商务座" in arguments("train", fast)
    back, ask = parse({"message": "后天下午查返程回上海", "query": fast}, TODAY)
    assert not ask and back["origin"] == "杭州" and back["city"] == "上海"
    assert back["period"] == "下午" and back["date"] == "2026-12-25"


def test_hotel_filters_and_separate_budgets():
    q, ask = parse(
        {"message": "明天广州到上海两天，经济舱机票预算900，酒店每晚300以内，双床房"},
        TODAY,
    )
    assert not ask and q["kinds"] == ["flight", "hotel"]
    assert q["ticketMax"] == 900 and q["maxPrice"] == 300
    assert "经济舱" in arguments("flight", q)
    assert "twin" in arguments("hotel", q) and q["nights"] == 1
    q, ask = parse({"message": "改成民宿，住两晚，不限床型", "query": q}, TODAY)
    assert not ask and q["nights"] == 2 and q["kinds"] == ["hotel"]
    assert "homestay" in arguments("hotel", q) and "--hotel-bed-types" not in arguments(
        "hotel", q
    )
    q, ask = parse({"message": "明天查广州我朋友家附近的酒店"}, TODAY)
    assert not ask and not q["area"]


def item(dep, no="G120", price=51):
    return {
        "journeys": [
            {
                "segments": [
                    {
                        "depDateTime": dep.isoformat(" "),
                        "arrDateTime": (dep + timedelta(minutes=80)).isoformat(" "),
                        "marketingTransportNo": no,
                        "seatClassName": "二等座",
                        "depStationName": "上海虹桥站",
                        "arrStationName": "杭州东站",
                    }
                ]
            }
        ],
        "price": str(price),
        "jumpUrl": "https://router.feizhu.com/tickets",
        "totalDuration": "80",
    }


def test_time_and_partial_failure():
    q, _ = parse({"message": "今天上海到杭州的高铁"}, TODAY)
    reversed_trip = item(NOW + timedelta(hours=1))
    reversed_trip["journeys"][0]["segments"][0].update(
        depCityName="杭州", arrCityName="上海"
    )
    assert normalize("train", reversed_trip, q) is None

    class Provider:
        async def search_live(self, kind, args):
            assert str(TODAY) in args
            if kind == "flight":
                raise FlyAIError("flyai_timeout", 504)
            if kind == "hotel":
                return []
            return [
                item(NOW + timedelta(hours=1)),
                item(NOW - timedelta(hours=1)),
                item(NOW + timedelta(days=1)),
                item(NOW + timedelta(hours=2), "K100"),
                item(NOW + timedelta(hours=1), "G9", 25),
            ]

    data = asyncio.run(
        search({"message": "今天上海到杭州，高铁、机票和酒店"}, Provider(), NOW)
    )
    assert "超时" in data["groups"]["flight"]["error"]
    assert not data["groups"]["hotel"]["items"]
    rows = data["groups"]["train"]["items"]
    assert [r["name"] for r in rows] == ["G9", "G120"]
    assert not rows[0]["url"] and not rows[0]["quantity"]


def test_invalid_input():
    with pytest.raises(TypeError):
        parse({"message": {}}, TODAY)
    with pytest.raises(TypeError):
        parse({"query": {"kinds": "hotel"}}, TODAY)


def test_advisor_independent_preferences_and_city():
    from web.travel_advisor import criteria

    q, ask = criteria({"message": "我想去北京玩三天"}, TODAY)
    assert "从哪" in ask and q["city"] == "北京"
    q, ask = criteria(
        {
            "message": "明天从贵阳出发，舒服一些，列车价格适中，酒店评分非常好，价格也偏便宜",
            "query": q,
        },
        TODAY,
    )
    assert not ask and q["travelStyle"] == "balanced" and q["stayStyle"] == "rated"
    assert q["kinds"] == ["train", "hotel"] and q["daysCount"] == 3
    q, ask = criteria({"message": "最舒适的酒店，最便宜的票", "query": q}, TODAY)
    assert not ask and q["travelStyle"] == "cheap" and q["stayStyle"] == "comfortable"
    q, ask = criteria({"message": "酒店要评分4.8以上的", "query": q}, TODAY)
    assert not ask and q["minRating"] == 4.8 and q["date"] == "2026-12-24"
    assert (
        normalize(
            "hotel",
            {
                "name": "银川北京西路酒店",
                "price": 50,
                "latitude": "38.48",
                "longitude": "106.12",
            },
            q,
        )
        is None
    )


class AdvisorProvider:
    async def search_live(self, kind, args):
        if kind == "flight":
            return []
        if kind == "hotel":
            self.checkin = args[args.index("--check-in-date") + 1]
            return [
                {"name": "小旅馆", "price": 110},
                {"name": "钟点休息室", "price": 20, "rate": 5},
                {"name": "舒适酒店", "rate": "4.9", "price": 165, "star": "高档型"},
                {"name": "华丽酒店", "price": 1400, "star": "豪华型", "rate": 4.5},
            ]
        fast = item(NOW + timedelta(hours=2), "G50", 140)
        slow = item(NOW + timedelta(hours=1), "K88", 110)
        unavailable = item(NOW + timedelta(hours=3), "G99", 1)
        unavailable["journeys"][0]["segments"][0]["quantity"] = 0
        leg = slow["journeys"][0]["segments"][0]
        leg.update(
            arrDateTime=(NOW + timedelta(days=1)).isoformat(" "), seatClassName="硬座"
        )
        slow["totalDuration"] = 1380
        return [slow, fast, unavailable]


def test_advisor_comfort_and_overnight():
    provider = AdvisorProvider()

    def ask(text, query=None):
        return asyncio.run(
            search({"advise": True, "message": text, "query": query}, provider, NOW)
        )

    a = ask("今天上海到杭州玩三天，舒服点，酒店高分又便宜")
    assert a["advice"]["ride"]["name"] == "G50"
    assert a["advice"]["stay"]["name"] == "舒适酒店"
    assert "4.9" in a["advice"]["stay"]["why"]
    b = ask("车票最便宜，酒店最便宜", a["query"])
    assert b["advice"]["ride"]["name"] == "K88"
    assert b["advice"]["stay"]["name"] == "小旅馆"
    assert b["advice"]["nights"] == 1 and provider.checkin == "2026-12-24"
    c = ask("十点后再出发，酒店评分5分以上", b["query"])
    assert c["advice"]["ride"]["name"] == "G50"
    assert c["advice"]["stay"] is None and "评分" in c["groups"]["hotel"]["error"]


def test_restricted_provider_and_unknown_rating():
    class Restricted:
        async def search_live(self, kind, args):
            if kind == "hotel":
                return [{"name": "普通酒店", "price": 160, "rate": None}]
            raise FlyAIError("flyai_restricted", 451)

    body = {"advise": True, "message": "明天上海去杭州三天，酒店评分好又便宜"}
    result = asyncio.run(search(body, Restricted(), NOW))
    assert result["groups"]["train"]["unavailable"]
    assert "限制" in result["groups"]["flight"]["error"]
    assert not result["advice"]["ride"]
    assert result["advice"]["stay"]["rating"] is None
    assert "具体评分待核实" in result["advice"]["stay"]["why"]
