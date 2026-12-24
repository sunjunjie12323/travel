"""Read-only FlyAI shopping for the journal. No chat transcript or traveler data goes to the CLI."""

from __future__ import annotations

import asyncio
import math
import re
import threading
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlsplit

if __package__:
    from .ai_config import _flyai_bundle
    from .cities import CITIES
    from .city_coords import CITY_COORDS
    from .flyai_client import FlyAIClient, FlyAIConfig, FlyAIError
else:
    from ai_config import _flyai_bundle
    from cities import CITIES
    from city_coords import CITY_COORDS
    from flyai_client import FlyAIClient, FlyAIConfig, FlyAIError

CST = timezone(timedelta(hours=8))
CLIENT = FlyAIClient(FlyAIConfig(_flyai_bundle(), 12, 0))
CAPACITY = threading.BoundedSemaphore(3)
NAMES = {"train": "列车", "flight": "机票", "hotel": "酒店"}
MATCH = {
    "train": r"高铁|动车|火车|列车|车票|车次|铁路|12306|硬卧|软卧|二等座|一等座|商务座",
    "flight": r"飞机(?!场)|机票|航班|航空|机舱|经济舱|商务舱|头等舱|直飞|飞往|飞到|[一-鿿]飞(?!猪|机场)[一-鿿]",
    "hotel": r"酒店|宾馆|房价|住宿|民宿|客栈|订房|住店|入住|双床|大床|每晚",
}
CITIES_RE = re.compile(
    "|".join(
        map(
            re.escape,
            sorted(
                set(CITIES)
                | {
                    "海口",
                    "哈密",
                    "漠河",
                    "丽水",
                    "六盘水",
                    "黔西",
                    "黔东南",
                    "盘州",
                    "桐梓",
                    "黄山",
                    "婺源",
                    "义乌",
                    "张家界",
                    "恩施",
                    "西昌",
                    "大同",
                    "延吉",
                    "北海",
                    "厦门",
                    "南平",
                    "福州",
                    "景德镇",
                    "海拉尔",
                    "西双版纳",
                    "大阪",
                    "东京",
                    "曼谷",
                    "新加坡",
                    "首尔",
                    "吉隆坡",
                    "普吉岛",
                    "巴黎",
                    "伦敦",
                    "纽约",
                },
                key=len,
                reverse=True,
            ),
        )
    )
)
DATES = re.compile(
    r"(?<!\d)(?:(\d{4})[-/.年])?(\d{1,2})[月./-](\d{1,2})(?:号|日)?(?!\d)"
    r"|大后天|后天|明天|明早|明晚|今天|今晚|今早|(?:本|这|下下|下)?(?:周|星期)[一二三四五六日天末]"
    r"|(?<!\d)(\d{1,2})(?:号|日)(?!游)"
)
CITY = re.compile(r"[一-鿿a-zA-Z][一-鿿a-zA-Z ·]{0,29}")
NUMBER = "零一二三四五六七八九十"
HOURS = {
    "凌晨": (0, 5),
    "早上": (5, 10),
    "上午": (0, 12),
    "中午": (11, 14),
    "下午": (12, 18),
    "晚上": (18, 24),
}
LINK_HOSTS = ("feizhu.com", "fliggy.com", "alitrip.com")
SEATS = ("一等座", "二等座", "商务座", "硬卧", "软卧")
CABINS = ("经济舱", "商务舱", "头等舱")
BED_TYPES = {"大床": "king", "双床": "twin"}
HOTEL_TYPES = {"民宿": "homestay", "客栈": "inn"}


def city(value):
    return (
        value.strip()
        if isinstance(value, str) and CITY.fullmatch(value.strip())
        else ""
    )


def positive(value, default=0, limit=100000):
    return (
        int(value)
        if re.fullmatch(r"[0-9]{1,6}", str(value)) and 0 < int(value) <= limit
        else default
    )


def read_date(token, today):
    year, month, day, short = token.groups()
    if day:
        result = date(int(year or today.year), int(month), int(day))
        if not year and result < today:
            result = result.replace(year=today.year + 1)
        return result
    if short:
        n = int(short)
        if n < today.day:
            return date(today.year + (today.month == 12), today.month % 12 + 1, n)
        return today.replace(day=n)
    word = token[0]
    if "周" in word or "星期" in word:
        dow = "一二三四五六日".index(word[-1].replace("天", "日").replace("末", "六"))
        delta = dow - today.weekday() + 7 * word.count("下")
        if delta < 0 and not word.startswith(("这", "本")):
            delta += 7
    else:
        delta = {"今": 0, "明": 1, "后": 2, "大": 3}[word[0]]
    return today + timedelta(days=delta)


def parse(body, today):
    if not isinstance(body, dict) or not isinstance(body.get("message", ""), str):
        raise TypeError
    text = re.sub(r"两(?=[晚天夜])", "二", body.get("message", "").strip()[:1200])
    prior = body.get("query") or {}
    if not isinstance(prior, dict):
        raise TypeError
    kinds = [key for key, pattern in MATCH.items() if re.search(pattern, text)]
    if re.search(r"交通|票价|出行方式", text) and not any(
        k in kinds for k in ("train", "flight")
    ):
        kinds = ["train", "flight", *kinds]
    requested = prior.get("kinds", [])
    if not isinstance(requested, list):
        raise TypeError
    kinds = kinds or [k for k in NAMES if k in requested] or list(NAMES)
    origin, dest = city(prior.get("origin")), city(prior.get("city"))
    moment = str(prior.get("date") or "")[:10]
    period = prior.get("period") if prior.get("period") in list(HOURS) else ""
    nights = positive(prior.get("nights"), 1, 30)
    ceiling = positive(prior.get("maxPrice"))
    transport = positive(prior.get("ticketMax"))
    fast = prior.get("fast") is True

    def choice(key, values, reset):
        found = next((v for v in values if v in text), "")
        old = prior.get(key)
        return found or (
            old if not re.search(reset, text) and old in tuple(values) else ""
        )

    seat = choice("seat", SEATS, "不限坐席|不限席别|所有车次|不限车次")
    cabin = choice("cabin", CABINS, "不限舱位")
    bed = choice("bed", BED_TYPES, "不限床型")
    property_type = choice("property", HOTEL_TYPES, "酒店|不限住宿")
    area = city(prior.get("area"))
    budgets = re.finditer(
        r"(?:每晚|一晚|预算|不超(?:过)?|最多|上限|低于|控制在|¥|￥)\s*(\d{2,5})(?!\d)|(?<!\d)(\d{2,5})\s*(?:元|块)?(?:以内|以下|左右|一晚|每晚)",
        text,
    )
    if "不限价" in text or "不限预算" in text:
        ceiling = transport = 0
    else:
        for budget in budgets:
            cap = int(budget[1] or budget[2])
            before = text[: budget.start()]
            if re.search("总预算$", before + budget[0].split(str(cap))[0]):
                continue
            is_ticket = re.search(
                r"(机票|车票|票价|飞机|航班|高铁|列车|交通|火车)(?:不超过|预算|最多|在|价格)?\s*$",
                before,
            )
            if "hotel" in kinds and not is_ticket:
                ceiling = cap
            else:
                transport = cap
    returning = re.search("返程|回程|反过来|返回去", text)
    if returning:
        period = ""
    if "不限时间" in text or "全天" in text:
        period = ""
    else:
        period = next(
            (key for key in HOURS if key in text),
            "早上"
            if "明早" in text
            else "晚上"
            if "明晚" in text or "今晚" in text
            else period,
        )
    if re.search("高铁|动车", text):
        fast = True
        if seat in ("硬卧", "软卧"):
            seat = ""
    if re.search("普速|所有车次|不限车次|火车|硬卧|软卧", text):
        fast = False
    locations = list(CITIES_RE.finditer(text))
    cities = list(dict.fromkeys(m[0] for m in locations))
    previous = dest
    if returning:
        moment = ""
        if len(cities) < 2:
            origin, dest = dest, origin
        if (
            not re.search("去程|往返|酒店|住宿", text)
            and "hotel" in kinds
            and len(kinds) > 1
        ):
            kinds.remove("hotel")
    if kinds == ["hotel"] and len(cities) == 1:
        dest = cities[0]
    elif len(cities) >= 2:
        origin, dest = cities[:2]
        if re.search(r"(?:去|到)" + origin + r".*?从" + dest, text):
            origin, dest = dest, origin
        if kinds == ["hotel"] and not re.search(r"出发|到|去|飞|→", text):
            dest = cities[0]
    elif cities:
        place = cities[0]
        if (
            re.search(
                r"(?:从|我在)"
                + place
                + "|"
                + place
                + r"(市)?出发|出发地.{0,3}"
                + place,
                text,
            )
            or not origin
            and dest
            and place != dest
            and kinds != ["hotel"]
            and not re.search("去|到|改成|目的地", text)
        ):
            origin = place
        else:
            dest = place
    if dest != previous or "不限位置" in text:
        area = ""
    around = re.search(r"([一-鿿]{2,14})(?:附近|周边|旁边)", text)
    if around:
        poi = around[1].split(dest)[-1] if dest else around[1]
        poi = re.split(
            r"换到|改到|住在|入住|在|查一下|查|找|去|靠近|离|今天|明天|后天", poi
        )[-1]
        if re.fullmatch(r"[东西南北]?(?:高铁|火车)?站|机场", poi) and dest:
            poi = dest + poi
        if not re.search(r"我|你|公司|朋友|这里|那里|酒店|[他她]家|学校|父母", poi):
            area = city(poi)
    periods = re.search(
        r"([0-9]{1,2}|[一二三四五六七八九十])\s*(晚|夜)", text
    ) or re.search(r"([0-9]{1,2}|[一二三四五六七八九十])\s*(天)", text)
    if periods:
        amount = int(periods[1]) if periods[1].isdigit() else NUMBER.index(periods[1])
        nights = max(1, amount - int("天" in periods[2]))
    error = ""
    try:
        dates = [read_date(item, today) for item in DATES.finditer(text)]
        if dates:
            moment = dates[0].isoformat()
        if len(dates) > 1 and "hotel" in kinds:
            nights = (dates[1] - dates[0]).days
        if moment:
            selected = date.fromisoformat(moment)
            moment = selected.isoformat()
            if selected < today:
                error = "这个日期已经过去了，请告诉我新的出发或入住日期。"
                moment = ""
    except (ValueError, OverflowError):
        moment = ""
        error = "日期不太对，请告诉我具体的月和日。"
    if re.search(r"上周|昨天|前天|去年", text):
        error = "只能查今天或以后的日期。你打算哪天出发？"
    if "hotel" in kinds and not 1 <= nights <= 30:
        error = "一次可查 1 到 30 晚，请告诉我入住日期和晚数。"
        nights = 1
    if not error and re.search("往返|来回", text) and kinds != ["hotel"]:
        error = "交通目前按单程查价。请先告诉我去程日期，之后可以单独查返程。"
    if (
        not error
        and re.search("中转|转机|换乘", text)
        and not re.search("不.*(?:中转|转机|换乘)", text)
        and kinds != ["hotel"]
    ):
        error = "目前只能查直达班次。可以改查直达，或分开查询每一程。"
    if not error and fast and seat in ("硬卧", "软卧") and "train" in kinds:
        error = "卧铺和仅看高铁动车的条件冲突，请修改席别或取消高铁筛选。"
    if not error and not dest:
        error = (
            "想去哪个城市？"
            if origin or kinds == ["hotel"]
            else "从哪座城市出发，去哪里？"
        )
    if not error and kinds != ["hotel"] and (not origin or origin == dest):
        error = (
            "从哪个城市出发，去" + dest + "？"
            if not origin
            else "出发地和目的地相同，请告诉我两个不同的城市。"
        )
    if not error and not moment:
        error = (
            "哪天入住，住几晚？"
            if kinds == ["hotel"]
            else "哪天出发？可以直接说“明天”或具体日期。"
        )
    criteria = {
        "kinds": kinds,
        "origin": origin,
        "city": dest,
        "date": moment,
        "nights": nights,
        "maxPrice": ceiling,
        "ticketMax": transport,
        "period": period,
        "seat": seat,
        "cabin": cabin,
        "bed": bed,
        "property": property_type,
        "area": area,
        "fast": fast,
    }
    return criteria, error


def arguments(kind, q):
    if kind == "hotel":
        end = date.fromisoformat(q["date"]) + timedelta(days=q["nights"])
        args = [
            "--dest-name",
            q["city"],
            "--check-in-date",
            q["date"],
            "--check-out-date",
            end.isoformat(),
        ]
        if q["maxPrice"]:
            args += ["--max-price", str(q["maxPrice"])]
        if q["area"]:
            args += ["--poi-name", q["area"]]
        if q["bed"]:
            args += ["--hotel-bed-types", BED_TYPES[q["bed"]]]
        if q["property"]:
            args += ["--hotel-types", HOTEL_TYPES[q["property"]]]
        return args
    args = [
        "--origin",
        q["origin"],
        "--destination",
        q["city"],
        "--dep-date",
        q["date"],
        "--journey-type",
        "1",
        "--sort-type",
        "3",
    ]
    if q["period"]:
        start, end = HOURS[q["period"]]
        args += ["--dep-hour-start", str(start), "--dep-hour-end", str(end - 1)]
    if q["ticketMax"]:
        args += ["--max-price", str(q["ticketMax"])]
    if kind == "train" and (q["seat"] or q["fast"]):
        # Filter before the provider's ten-result cap so slow services don't crowd out EMUs.
        args += ["--seat-class-name", q["seat"] or "二等座,一等座,商务座"]
    if kind == "flight" and q["cabin"]:
        args += ["--seat-class-name", q["cabin"]]
    return args


def clean(s, limit=80):
    return (
        str(s).strip()[:limit]
        if isinstance(s, (str, int, float)) and not isinstance(s, bool)
        else ""
    )


def price(value):
    hit = re.fullmatch(
        r"[¥￥]?\s*(\d{1,6}(?:\.\d{1,2})?)\s*(?:元)?(?:起)?", clean(value)
    )
    return float(hit[1]) if hit and float(hit[1]) > 0 else None


def booking_link(value, hosts=LINK_HOSTS):
    if (
        not isinstance(value, str)
        or not value.startswith("https://")
        or len(value) > 8192
    ):
        return ""
    try:
        u = urlsplit(value)
        if u.username or u.password or "\\" in value or u.port not in (443, None):
            return ""
        if u.hostname and any(
            u.hostname == h or u.hostname.endswith("." + h) for h in hosts
        ):
            return value
    except ValueError:
        pass
    return ""


def hotel_distance(raw, dest):
    center = CITY_COORDS.get(dest.removesuffix("市"))
    if not center:
        return None
    try:
        lat, lon = float(raw["latitude"]), float(raw["longitude"])
        if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (not lat and not lon):
            return None
        return round(
            111.2
            * math.hypot(
                lat - center[0], (lon - center[1]) * math.cos(math.radians(center[0]))
            ),
            1,
        )
    except (KeyError, TypeError, ValueError, OverflowError):
        return None


def normalize(kind, raw, q):
    if kind == "hotel":
        distance = hotel_distance(raw, q["city"])
        # A street named after the destination can surface in a different city.
        if distance is not None and distance > 200:
            return None
        amount = price(raw.get("price"))
        score = clean(raw.get("reviewScore") or raw.get("rating") or raw.get("rate"))
        rating = float(score) if re.fullmatch(r"[1-5](?:\.\d{1,2})?", score) else 0
        if not clean(raw.get("name")) or (
            q["maxPrice"] and (not amount or amount > q["maxPrice"])
        ):
            return None
        return {
            "name": clean(raw["name"]),
            "centerKm": distance,
            "price": amount,
            "rating": rating if 0 < rating <= 5 else None,
            "area": clean(raw.get("interestsPoi")),
            "address": clean(raw.get("address")),
            "star": clean(raw.get("star")),
            "picture": booking_link(raw.get("mainPic"), ("img.alicdn.com",)),
            "url": booking_link(raw.get("detailUrl") or raw.get("jumpUrl")),
        }
    journeys = raw.get("journeys")
    if (
        not isinstance(journeys, list)
        or len(journeys) != 1
        or not isinstance(journeys[0], dict)
    ):
        return None
    legs = journeys[0].get("segments")
    if not isinstance(legs, list) or len(legs) != 1 or not isinstance(legs[0], dict):
        return None
    s = legs[0]
    no = clean(s.get("marketingTransportNo"), 16)
    for field, expected in (("depCityName", q["origin"]), ("arrCityName", q["city"])):
        actual = clean(s.get(field)).removesuffix("市")
        target = expected.removesuffix("市")
        if (
            actual
            and CITIES_RE.fullmatch(target)
            and CITIES_RE.fullmatch(actual)
            and actual != target
        ):
            return None
    if not no or clean(s.get("depDateTime"))[:10] != q["date"]:
        return None
    try:
        dep = datetime.fromisoformat(s["depDateTime"])
        arr = datetime.fromisoformat(s["arrDateTime"])
        if arr <= dep:
            return None
    except (KeyError, ValueError, TypeError):
        return None
    if q["period"]:
        start, end = HOURS[q["period"]]
        if not start <= dep.hour < end:
            return None
    amount = price(raw.get("ticketPrice") or raw.get("price"))
    if q["ticketMax"] and (not amount or amount > q["ticketMax"]):
        return None
    seat = clean(s.get("seatClassName"))
    if kind == "flight" and q["cabin"] and seat != q["cabin"]:
        return None
    if kind == "train" and (
        (q["fast"] and no[0] not in "GDC") or (q["seat"] and seat != q["seat"])
    ):
        return None

    def station(prefix):
        return (
            clean(s.get(prefix + "StationName"))
            or clean(s.get(prefix + "StationShortName"))
        ) + clean(s.get(prefix + "Term"))

    return {
        "name": no,
        "brand": clean(s.get("marketingTransportName")),
        "depart": dep.strftime("%H:%M"),
        "arrive": arr.strftime("%H:%M"),
        "days": (arr.date() - dep.date()).days,
        "start": station("dep"),
        "end": station("arr"),
        "seat": seat,
        "price": amount,
        "minutes": positive(raw.get("totalDuration"), limit=10000),
        "quantity": clean(s.get("quantity"), 8) if kind == "train" else "",
        "url": booking_link(raw.get("jumpUrl")) if kind == "flight" else "",
    }


async def search(body, client=CLIENT, now=None):
    now = now or datetime.now(CST)
    if isinstance(body, dict) and body.get("advise") is True:
        if __package__:
            from .travel_advisor import advise
        else:
            from travel_advisor import advise
        return await advise(body, client, now)
    q, question = parse(body, now.date())
    if question:
        return {"query": q, "question": question}

    timestamps = []

    async def group(kind):
        try:
            hits = await client.search_live(kind, arguments(kind, q))
            timestamps.append(getattr(hits, "checked_at", now).astimezone(CST))
            rows = []
            for raw in hits:
                row = normalize(kind, raw, q)
                if row and not (
                    kind != "hotel"
                    and q["date"] == now.date().isoformat()
                    and row["depart"] <= now.strftime("%H:%M")
                ):
                    rows.append(row)
            rows.sort(key=lambda row: row["price"] or float("inf"))
            return {"items": rows[:10]}
        except FlyAIError as e:
            if e.status == 451:
                return {
                    "items": [],
                    "restricted": True,
                    "unavailable": True,
                    "error": "飞猪风控限制了实时报价，已暂停请求。可直接到平台核实。",
                }
            return {
                "items": [],
                "error": "平台响应超时，请重查。"
                if e.status == 504
                else "飞猪暂未返回可用数据，请稍后重查。",
            }
        except (ValueError, TypeError, OverflowError, KeyError):
            return {"items": [], "error": "平台数据格式有变化，请稍后重查。"}

    groups = await asyncio.gather(*(group(k) for k in q["kinds"]))
    return {
        "query": q,
        "groups": dict(zip(q["kinds"], groups)),
        "checkedAt": min(timestamps, default=now).isoformat(timespec="seconds"),
        "source": "飞猪 FlyAI",
    }


def handle(body):
    if not CAPACITY.acquire(blocking=False):
        return {
            "question": "查询的人较多，请稍后再试。",
            "query": parse(body, datetime.now(CST).date())[0],
        }
    try:
        return asyncio.run(search(body))
    finally:
        CAPACITY.release()
