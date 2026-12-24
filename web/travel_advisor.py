"""Choose a feasible outbound trip and stay from current FlyAI offers."""

from __future__ import annotations

import asyncio
import re
from datetime import datetime, timedelta

if __package__:
    from .travel_offers import (
        CST,
        MATCH,
        NUMBER,
        FlyAIError,
        arguments,
        normalize,
        parse,
        positive,
    )
else:
    from travel_offers import (
        CST,
        MATCH,
        NUMBER,
        FlyAIError,
        arguments,
        normalize,
        parse,
        positive,
    )

TICKET = r"车票|车次|高铁|火车|列车|交通|机票|飞机|航班|票|路费"
STAY = r"酒店|住宿|住得|住的|旅店|宾馆|房间|民宿|客栈|每晚|住好"
ECONOMY = r"最便宜|省钱|最低|低价|最省|最划算|越便宜|便宜|省一点|实惠|穷游|便宜点"
COMFORT = r"舒服|舒适|轻松|不赶|不折腾|少折腾|慢游|爸妈|老人|孩子|亲子|休息好|住好|品质"
VALUE = r"适中|均衡|划算|性价比|中等|别太贵|别太便宜|不太贵|折中|平衡|合理"
RATED = r"高分|评分|好评|口碑|评价|评[价分]好|好一点"
MODES = ("cheap", "balanced", "comfortable", "rated", "fast")


def styles(message, old):
    travel = old.get("travelStyle") if old.get("travelStyle") in MODES else "balanced"
    stay = old.get("stayStyle") if old.get("stayStyle") in MODES else "balanced"
    # Interpret the modifiers close to each noun separately, even without punctuation.
    clauses = re.split(
        r"[，。,；;！、\n]|但是|不过|同时|以及|还有|和(?=最|价格|评分|便宜|舒适|舒服)",
        message,
    )
    recent = ""
    for chunk in clauses:
        if not chunk:
            continue
        subjects = list(re.finditer(f"({TICKET})|({STAY})", chunk))
        parts = [chunk]
        if len(subjects) > 1 and bool(subjects[0][1]) != bool(subjects[-1][1]):
            gap = chunk[subjects[0].end() : subjects[-1].start()]
            split = (
                subjects[-1].start()
                if re.search(f"{VALUE}|{ECONOMY}|{COMFORT}|{RATED}", gap)
                and not re.search(
                    f"{VALUE}|{ECONOMY}|{COMFORT}|{RATED}", chunk[: subjects[0].start()]
                )
                else subjects[0].end()
            )
            parts = [chunk[:split], chunk[split:]]
        for phrase in parts:
            trip = bool(re.search(TICKET, phrase))
            hotel = bool(re.search(STAY, phrase))
            rated = bool(re.search(RATED, phrase))
            if (
                not trip
                and not hotel
                and re.search("价格[也偏]|价钱也|同时还要|还要便宜", phrase)
            ):
                if recent == "rated":
                    continue
                trip, hotel = recent == "travel", recent == "stay"
            if hotel or rated or trip:
                recent = "rated" if rated else "stay" if hotel else "travel"
            if re.search(r"最快|最短|省时间|用时短", phrase):
                travel = "fast"
                continue
            mode = None
            if re.search(VALUE, phrase):
                mode = "balanced"
            elif re.search(COMFORT, phrase):
                mode = "comfortable"
            elif re.search(ECONOMY, phrase):
                mode = "cheap"
            if rated:
                stay = "rated"
            if mode and not (hotel or rated):
                travel = mode
            if mode and not (trip or rated):
                stay = mode
    return travel, stay


def criteria(body, today):
    if not isinstance(body.get("message", ""), str):
        raise TypeError
    text = body.get("message", "")[:1200]
    # A rating such as 4.8 is not April 8.
    dates_text = re.sub(
        r"(?:评分|好评|评价)(?:不低于|至少|高于|在)?\s*[1-5]\.\d|[1-5]\.\d(?=\s*分)",
        "",
        text,
    )
    q, question = parse({**body, "message": dates_text}, today)
    old = body.get("query") or {}
    # "从上海出发，酒店便宜些" still answers the previous question about the origin.
    if (
        old.get("city")
        and q["kinds"] == ["hotel"]
        and re.search(r"从.{2,6}出发|^从.{2,6}[，,。]", text)
    ):
        route, _ = parse({**body, "message": dates_text + " 交通"}, today)
        q.update(origin=route["origin"], city=route["city"])
    travel, stay = styles(text, old)
    kinds = [k for k in ("train", "flight") if k in old.get("kinds", [])] or [
        "train",
        "flight",
    ]
    explicit = [k for k in ("train", "flight") if re.search(MATCH[k], text)]
    if explicit:
        kinds = explicit
    if re.search(r"都行|都可以|不限交通|火车飞机都|交通不限", text):
        kinds = ["train", "flight"]
    if re.search(r"(?:不坐|别选|不要|不想坐|不考虑)飞|不要机票|只坐火车", text):
        kinds = ["train"]
    if re.search(r"(?:不坐|别选|不要|不想坐|不考虑)(?:高铁|火车|列车)", text):
        kinds = ["flight"]
    days = positive(old.get("daysCount"), q["nights"] + 1, 31)
    dur = re.search(
        r"(?<!第)(\d{1,2}|[一二两三四五六七八九十])\s*(天|日游|晚|夜)", text
    )
    if dur:
        n = (
            int(dur[1])
            if dur[1].isdigit()
            else NUMBER.index(dur[1].replace("两", "二"))
        )
        days = n + int(dur[2] in ("晚", "夜"))
    elif "周末" in text and not old.get("daysCount"):
        days = 2
    if not 1 <= days <= 31:
        return q, "一次可以安排 1 至 31 天，这次想玩几天？"
    lodging = old.get("lodging") is not False
    if re.search(STAY, text):
        lodging = True
    if re.search(
        r"不住|不用住|免住宿|不用.{0,3}酒店|不要酒店|已有住处|只要车票|只查交通|只推荐.{0,3}(车票|机票|列车)",
        text,
    ):
        lodging = False
    no_trip = old.get("stayOnly") is True
    if explicit or "交通" in text or "出发" in text or re.search(TICKET, text):
        no_trip = False
    if re.search(
        "只.{0,4}(酒店|住宿|民宿)|不需要交通|不用.{0,3}(车票|交通)|已到达|当地游|本地玩",
        text,
    ):
        no_trip = True
    if (
        not old.get("city")
        and not old.get("daysCount")
        and q["kinds"] == ["hotel"]
        and not re.search("去|玩|行程|规划|路线|出发|票|交通", text)
    ):
        no_trip = True
    if no_trip:
        kinds = []
    if (lodging and days > 1) or no_trip:
        kinds.append("hotel")
    after = positive(old.get("after"), 0, 23)
    hour = re.search(
        r"(?:不早于|最早|等到|上午|早上|早晨)?(\d{1,2}|[七八九十])点(?:钟)?(?:以|之)?后",
        text,
    )
    if hour:
        after = int(hour[1]) if hour[1].isdigit() else NUMBER.index(hour[1])
        if after > 23:
            after = 0
    elif re.search(
        r"别太早|不用早起|不早起|不想早起|不要早起|不要太早|晚点走|别赶早|不要早班",
        text,
    ):
        after = 9
    if re.search("不限时间|全天|早班也行", text):
        after = 0
    floor = old.get("minRating", 0)
    if type(floor) not in (float, int) or not 0 <= floor <= 5:
        floor = 0
    rating = re.search(
        r"([1-5](?:\.\d)?)\s*分(?:以[上]|或更高|起)|(?:评分|好评|评价)(?:不低于|至少|高于|在)?\s*([1-5](?:\.\d)?)",
        text,
    )
    if rating:
        floor = float(rating[1] or rating[2])
        stay = "rated"
    if "不限评分" in text or "评分不限" in text:
        floor = 0
    q.update(
        kinds=kinds,
        travelStyle=travel,
        stayStyle=stay,
        daysCount=days,
        nights=max(1, days - 1),
        lodging=lodging,
        stayOnly=no_trip,
        after=after,
        minRating=floor,
        localTour="本地玩" in text
        or "当地游" in text
        or old.get("localTour") is True
        and no_trip,
    )
    # Recheck after broadening a hotel phrase into an itinerary with transport.
    if question and not question.startswith(
        ("从哪", "哪天", "想去哪个", "出发地和目的地")
    ):
        return q, question
    if not q["city"]:
        return q, "这次想去哪个城市？"
    if not no_trip and q["origin"] == q["city"]:
        return q, "出发地也是" + q["city"] + "。想在本地玩，还是从另一个城市出发？"
    if not no_trip and not q["origin"]:
        return q, "去" + q["city"] + "，从哪座城市出发" + (
            "？" if q["date"] else "，哪天走？可以直接说“明天从贵阳走”。"
        )
    if not q["date"]:
        return q, "哪天入住？" if no_trip else "哪天出发？我会按到达时间排第一天。"
    return q, ""


def duration(m):
    return (f"{m // 60}小时" if m >= 60 else "") + (f"{m % 60}分" if m % 60 else "")


def money(n):
    return f"¥{n:g}"


def rank_transport(rows, q):
    usable = [
        r
        for r in rows
        if r["price"]
        and r["quantity"] not in ("0", "无", "候补", "无票")
        and int(r["depart"][:2]) >= q["after"]
        and r["days"] < q["daysCount"]
    ]
    if not usable:
        return []
    style = q["travelStyle"]
    cheapest = min(usable, key=lambda r: r["price"])

    def score(r):
        hour = int(r["depart"][:2])
        late = int(r["arrive"][:2])
        fatigue = (140 if hour < 6 else 65 if hour < 8 else 0) + (
            140 if late >= 22 or late < 6 else 0
        )
        fatigue += r["days"] * 280 + (
            170 if r["seat"] in ("硬座", "无座", "站票") else 0
        )
        fatigue += 60 if r["kind"] == "flight" else 0
        time = (r["minutes"] or 1440) + (100 if r["kind"] == "flight" else 0)
        if style == "cheap":
            return (r["price"], fatigue + time)
        if style == "fast":
            return (r["minutes"] or 10000, r["price"])
        # Treat time and fatigue as relative costs, never as extra customer charges.
        return (
            r["price"] / max(100, cheapest["price"]) * 240
            + (time + fatigue) * (1.35 if style == "comfortable" else 0.62),
            r["price"],
        )

    ranked = sorted(usable, key=score)
    for r in ranked:
        notes = []
        if r["price"] == cheapest["price"]:
            notes.append("本轮符合条件的最低票价")
        else:
            notes.append("比最低票价多 " + money(r["price"] - cheapest["price"]))
            diff = cheapest["minutes"] - r["minutes"]
            if diff > 0 and r["minutes"]:
                notes.append("路上少花 " + duration(diff))
            elif r["depart"] > cheapest["depart"]:
                notes.append("可以晚些出门")
        if r["days"]:
            notes.append("次日抵达" if r["days"] == 1 else f"{r['days']} 天后抵达")
        elif r["arrive"] < "20:00":
            notes.append("当天能到，晚上留给自己")
        elif r["arrive"] >= "22:00":
            notes.append("到得较晚，先确认能否晚入住")
        if r["seat"] in ("硬座", "无座") and r["minutes"] >= 300:
            notes.append("长途" + r["seat"] + "会比较累")
        r["why"] = "，".join(notes) + "。"
    return ranked


def rank_hotels(rows, q):
    valid = [
        r
        for r in rows
        if r["price"]
        and not re.search(
            "休息室|小时房|钟点|计时|青旅|青年旅|床位|胶囊|太空舱|电竞|洗浴|足浴",
            r["name"],
        )
        and (r["rating"] or 0) >= q["minRating"]
    ]
    if not valid:
        return []
    style = q["stayStyle"]
    low = min(r["price"] for r in valid)

    def tier(r):
        return {"豪华型": 3, "高档型": 2, "舒适型": 1}.get(r["star"], 0)

    def score(r):
        price = r["price"] / max(120, low)
        rating = (
            (r["rating"] - 4) * 2
            if r["rating"]
            else 0.45 - (r["reviewRank"] - 1) * 0.045
            if r.get("reviewRank")
            else -0.55
        )
        if style == "cheap":
            return (r["price"], -rating)
        km = r["centerKm"]
        distance = 0 if q["area"] else min(45, km if km is not None else 15) * 0.066
        if q["area"] and q["area"] in r["area"] + r["address"] + r["name"]:
            distance = -1
        if style == "rated":
            return (
                0 if r["rating"] else 1 if r.get("reviewRank") else 2,
                price * 0.8 - rating * 1.9 - tier(r) * 0.22 + distance,
            )
        if style == "comfortable":
            return (price * 0.48 - rating * 1.1 - tier(r) * 0.95 + distance, r["price"])
        return (price - rating * 0.9 - tier(r) * 0.4 + distance, r["price"])

    ranked = sorted(valid, key=score)
    for r in ranked:
        notes = []
        if r["rating"]:
            notes.append(f"平台评分 {r['rating']:g} 分")
        elif r.get("reviewRank"):
            notes.append("来自飞猪按评分排序的结果，具体评分待核实")
        elif style in ("rated", "comfortable"):
            notes.append("平台未提供评分")
        if r["price"] == low:
            notes.append("本轮筛选中报价最低")
        elif r["star"]:
            notes.append(r["star"] + "，比最低报价多 " + money(r["price"] - low))
        else:
            notes.append("比最低报价多 " + money(r["price"] - low))
        if q["maxPrice"]:
            notes.append("在你的住宿上限内")
        if r["centerKm"] is not None:
            notes.append(f"距市中心直线约 {r['centerKm']:g} 公里")
        r["why"] = "。".join(notes) + "。"
    return ranked


async def advise(body, client, now):
    q, question = criteria(body, now.date())
    if question:
        return {"query": q, "question": question}

    restricted = set()
    timestamps = []

    async def batch(kind, order, query):
        args = arguments(kind, query)
        if kind == "hotel":
            args += ["--sort", order]
            if not q["property"]:
                args += ["--hotel-types", "hotel"]
            if not q["bed"]:
                args += ["--hotel-bed-types", "king,twin"]
        else:
            args[args.index("--sort-type") + 1] = order
            if q["after"] and not q["period"]:
                args += ["--dep-hour-start", str(q["after"])]
        try:
            records = await client.search_live(kind, args)
            timestamps.append(getattr(records, "checked_at", now).astimezone(CST))
            result = []
            for i, raw in enumerate(records):
                if not isinstance(raw, dict):
                    continue
                row = normalize(kind, raw, query)
                if not row:
                    continue
                if (
                    kind != "hotel"
                    and q["date"] == now.date().isoformat()
                    and row["depart"] <= now.strftime("%H:%M")
                ):
                    continue
                if order == "rate_desc":
                    row["reviewRank"] = i + 1
                row["kind"] = kind
                result.append(row)
            return result
        except FlyAIError as exc:
            if exc.status == 451:
                restricted.add(kind)
            return None
        except (TypeError, ValueError, OverflowError, KeyError):
            return None

    async def options(kind, query):
        # One ranking per category. Apply the traveler's remaining constraints locally.
        if kind == "hotel":
            order = "price_asc" if q["stayStyle"] == "cheap" else "rate_desc"
        else:
            order = "4" if q["travelStyle"] in ("fast", "comfortable") else "3"
        chunk = await batch(kind, order, query)
        unique = {}
        for row in chunk or []:
            key = (row["name"], row.get("seat"), row.get("depart"), row.get("address"))
            unique.setdefault(key, row)
        group = {"items": list(unique.values())}
        if chunk is None:
            group["error"] = "飞猪暂时没有返回数据，请稍后重试。"
            group["unavailable"] = True
            if kind in restricted:
                group["restricted"] = True
                group["error"] = (
                    "飞猪风控限制了实时报价，已暂停请求。可直接到平台核实。"
                )
        return group

    modes = [k for k in q["kinds"] if k != "hotel"]
    groups = dict(zip(modes, await asyncio.gather(*(options(k, q) for k in modes))))
    rides = rank_transport([r for g in groups.values() for r in g["items"]], q)
    if re.search(r"换一?[趟班]|换个(?:车次|航班)|另一[趟班]", body.get("message", "")):
        rides = [r for r in rides if r["name"] != body.get("previousRide")]
    offset = rides[0]["days"] if rides else 0
    checkin = datetime.fromisoformat(q["date"]).date() + timedelta(days=offset)
    nights = max(0, q["daysCount"] - 1 - offset)
    if q["stayOnly"]:
        nights = q["nights"]
    stays = []
    if "hotel" in q["kinds"] and nights:
        groups["hotel"] = await options(
            "hotel", {**q, "date": checkin.isoformat(), "nights": nights}
        )
        stays = rank_hotels(groups["hotel"]["items"], q)
        if re.search(r"换一?家|换个(?:酒店|住处)|另一家", body.get("message", "")):
            stays = [r for r in stays if r["name"] != body.get("previousStay")]
    elif "hotel" in q["kinds"]:
        groups["hotel"] = {
            "items": [],
            "error": "到达当天已是行程最后一天，不另安排住宿。",
        }
    for kind, group in groups.items():
        pool = stays if kind == "hotel" else [r for r in rides if r["kind"] == kind]
        group["items"] = sorted(pool[:10], key=lambda r: r["price"])
        if not pool and not group.get("error") and kind == "hotel" and q["minRating"]:
            group["error"] = "没有可核实达到指定评分的酒店。可以说“不限评分”再选。"
    return {
        "query": q,
        "groups": groups,
        "checkedAt": min(timestamps, default=now).isoformat(timespec="seconds"),
        "source": "飞猪 FlyAI",
        "advice": {
            "ride": rides[0] if rides else None,
            "stay": stays[0] if stays else None,
            "checkin": checkin.isoformat(),
            "nights": nights,
        },
    }
