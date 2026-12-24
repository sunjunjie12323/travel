"""Constrain a small, installed Ollama model to the days requested by the traveller."""

from __future__ import annotations

import json
import re
from datetime import date, timedelta

import httpx

if __package__:
    from .city_coords import CITY_COORDS
    from .providers import ProviderError
else:
    from city_coords import CITY_COORDS
    from providers import ProviderError

TEXT = {"type": "string"}
NUMBER = r"[0-9一二两三四五六七八九十]+"
# Optional examples of real places, grouped by neighbourhood to discourage backtracking.
NEARBY = {
    "贵阳": [
        "甲秀楼、南明河、青云市集",
        "黔灵山公园、贵州省博物馆",
        "天河潭、青岩古镇、花溪公园",
        "文昌阁、民生路、喷水池",
    ],
    "杭州": [
        "断桥残雪、白堤、平湖秋月",
        "灵隐寺、龙井村、九溪烟树",
        "中国丝绸博物馆、雷峰塔、苏堤",
        "南宋御街、河坊街",
    ],
}
MUSEUMS = {
    "贵阳": ["贵州省博物馆", "贵州省民族博物馆", "贵州省地质博物馆", "贵阳市美术馆"],
    "杭州": [
        "中国茶叶博物馆",
        "浙江省博物馆",
        "中国丝绸博物馆",
        "杭州博物馆",
        "中国美术学院美术馆",
    ],
}


def _object(**fields):
    return {"type": "object", "properties": fields, "required": list(fields)}


def _num(raw):
    if len(raw) > 5:
        return 0
    if raw.isdecimal():
        return int(raw)
    if "十" in raw:
        tens, units = raw.split("十", 1)
        return (_num(tens) or 1) * 10 + _num(units)
    return max(0, "零一二三四五六七八九".find(raw.replace("两", "二")))


def _search(pattern, text):
    match = re.search(pattern, text)
    return _num(match[1]) if match else 0


def _date(text, today):
    match = re.search(r"(?:(\d{4})[-年/])?(\d{1,2})[月/-](\d{1,2})(?:日|号)?", text)
    if match:
        try:
            start = date(int(match[1] or today.year), int(match[2]), int(match[3]))
            if not match[1] and start < today:
                start = start.replace(year=start.year + 1)
            return start
        except ValueError:
            return None
    for k, offset in (
        ("后天", 2),
        ("明天", 1),
        ("今天", 0),
        ("周末", (5 - today.weekday()) % 7),
    ):
        if k in text:
            return today + timedelta(
                days=offset + (7 if k == "周末" and "下周末" in text else 0)
            )
    return None


async def _ask(model, instructions, context, schema):
    try:
        async with httpx.AsyncClient(timeout=75, trust_env=False) as client:
            response = await client.post(
                "http://127.0.0.1:11434/api/chat",
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": instructions},
                        {"role": "user", "content": context},
                    ],
                    "format": schema,
                    "stream": False,
                    "options": {
                        "temperature": 0.18,
                        "num_ctx": 8192,
                        "num_predict": 4500,
                    },
                },
            )
            response.raise_for_status()
            return json.loads(response.json()["message"]["content"])
    except httpx.HTTPError as exc:
        raise ProviderError("ai_upstream_error", 502, "本地导游暂时不可用") from exc
    except (KeyError, ValueError, TypeError) as exc:
        raise ProviderError(
            "ai_invalid_json", 422, "行程未生成完整，请重试或分段规划。"
        ) from exc


def _days(message, previous, full_text, focus=0):
    targets = [_num(x) for x in re.findall(rf"第\s*({NUMBER})\s*[天日]", message)]
    duration = re.sub(
        rf"(?:第\s*{NUMBER}|最后一)\s*天", "", message if previous else full_text
    )
    count = _search(rf"({NUMBER})\s*(?:天|日游)", duration)
    if previous:
        more = _search(rf"(?:加|增加|多玩|多|延长)({NUMBER})天", message)
        less = _search(rf"(?:少玩|减少|减掉|缩短)({NUMBER})天", message)
        count = previous + more - less if more or less else count or previous
    if not count and not previous:
        count = 1 if "当天" in message else 2
    if not 1 <= count <= 31:
        raise ProviderError("ai_invalid_json", 422, "一次可规划 1 至 31 天。")
    if not previous:
        return count, list(range(1, count + 1))
    if "最后一天" in message:
        targets.append(count)
    if not targets and focus and re.search("这天|这一天|当天|第.{1,2}站", message):
        targets.append(focus)
    if "第" in message:
        keep = re.findall(rf"第({NUMBER})天(?:保持)?(?:不变|不要改|不动|照旧)", message)
        targets = [k for k in targets if k not in [_num(n) for n in keep]]
    if targets and any(d < 1 or d > count for d in targets):
        raise ProviderError(
            "ai_invalid_json", 422, f"当前共有 {count} 天。可以先说想增加几天。"
        )
    if count > previous:
        targets.extend(range(previous + 1, count + 1))
    return count, sorted(set(targets)) or list(range(1, count + 1))


def _start_time(message):
    m = re.search(
        rf"(上午|早上|中午|下午|晚上)?\s*({NUMBER})(?:[:：](\d\d)|点(半|\d+分?)?)\s*(?:钟)?(?:以后|后|再|开始|才)?(?:出发|出门|开始|再出发|再出门|起步|起床)",
        message,
    )
    if not m:
        return None
    hour = _num(m[2])
    minute = 30 if m[4] == "半" else int((m[3] or m[4] or "0").rstrip("分"))
    if m[1] in ("下午", "晚上", "中午") and hour < 12:
        hour += 12
    return hour * 60 + minute if hour < 24 and minute < 60 else None


def _retime(stops, start):
    if start is None:
        return
    clock = start
    for i, stop in enumerate(stops):
        if stop.get("done"):
            continue
        if clock >= 1440:
            raise ProviderError(
                "ai_invalid_json", 422, "剩余时间不够安排这些地点，请减少一两站。"
            )
        stop["time"] = f"{clock // 60:02d}:{clock % 60:02d}"
        clock += min(150, max(30, (1439 - clock) // max(1, len(stops) - i - 1)))


async def reply(
    model, message, plan, history, context, today, preferences, *, confirmed=None
):
    latest = message.strip()
    previous = plan.get("count", 0)
    past = [m["content"][:500] for m in history[-6:] if m["role"] == "user"]
    text = latest if previous else "，".join(past + [latest])
    cities = sorted((c for c in CITY_COORDS if c in text), key=text.index)
    city = plan.get("city") or (cities[-1] if cities else "")
    if not isinstance(city, str) or not isinstance(plan.get("days", []), list):
        raise ProviderError("bad_request", 400, "行程内容格式有误")
    if previous and cities and re.search("改去|换成.*游|换个城市|目的地改", latest):
        city = cities[-1]
    if confirmed and not previous:
        city = confirmed["city"]
    info = re.search(
        r"讲讲|介绍|故事|为什么|有多远|有哪些|有什么|几点开|值得去|推荐|怎么去|怎么坐|在哪里|多少钱|好吃的|历史|怎么走|如何|吗$|[?？]$|^你好|^谢谢",
        latest,
    )
    if info and not re.search(
        "安排|规划|改成|换成|替换|加一|删掉|调整|出发|出门|玩几天|玩.{1,2}天", latest
    ):
        result = await _ask(
            model,
            "你是旅行导游，用简洁自然的中文回答最新问题，最多180字。讲解景点时，历史、年代和地点只依据随书景点资料，"
            "缺失的史实明确说无法确认。可以提醒游客留意景物细节。不要虚构票价、营业信息或故事。",
            context,
            _object(answer=TEXT),
        )
        return {"answer": result["answer"]}
    if not city:
        for area, groups in NEARBY.items():
            if any(s in text for group in groups for s in group.split("、")):
                city = area
                break
    if not city:
        result = await _ask(
            model,
            "仅抽取用户原话中明确出现的目的地名称。没有则填空字符串。",
            text,
            _object(city=TEXT),
        )
        city = result.get("city", "")
        if not city or city not in text:
            return {
                "answer": "想去哪座城市？告诉我目的地，我会结合你刚才的想法来安排。"
            }
    count, targets = _days(latest, previous, text, plan.get("focusDay", 0))
    if confirmed and not previous:
        count = confirmed["daysCount"]
        targets = list(range(1, count + 1))
    if previous and city != plan.get("city"):
        targets = list(range(1, count + 1))
    patch = {"city": city, "count": count, "days": []}
    if (
        not previous
        or city != plan.get("city")
        or plan.get("title") == f"{city} · {previous} 日游"
    ):
        patch["title"] = f"{city} · {count} 日游"
    if confirmed and not previous:
        if confirmed.get("origin"):
            patch["origin"] = confirmed["origin"]
    elif len(cities) > 1 and cities[0] != city:
        patch["origin"] = cities[0]
    elif not previous and preferences.get("from"):
        patch["origin"] = preferences["from"]
    start = _date(text, date.fromisoformat(today))
    if start and (not previous or "出发" in latest or "日期" in latest):
        patch["startDate"] = start.isoformat()
    if (
        previous
        and "startDate" in patch
        and count == previous
        and not re.search(
            "玩|游|想|点|站|行程|路线|[去到]..|预算|安排|酒店|周末|下雨|室内", latest
        )
    ):
        return {
            "answer": f"出发日期已改为 {start.isoformat()}，每天的安排都保留了。",
            "plan": patch,
        }
    budget = re.search(r"(?:总?预算|总共|总价)[^\d，。]{0,5}(\d+)", text)
    hotel = re.search(r"(?:每晚|酒店|住宿)[^\d，。]{0,9}(\d+)", text)
    if budget and (not hotel or budget.end() != hotel.end()):
        patch["budget"] = int(budget[1])
    if hotel:
        patch["maxPrice"] = int(hotel[1])
    elif not previous and str(preferences.get("price", "")).isdecimal():
        patch["maxPrice"] = int(preferences["price"])
    start_at = _start_time(latest)
    if (
        previous
        and start_at is None
        and re.search("睡懒觉|晚点出发|晚点出门|别太早", latest)
    ):
        start_at = 10 * 60 + 30
    if (
        previous
        and previous == count
        and city == plan.get("city")
        and start_at is not None
        and not re.search(
            "换|增加|取消|加入|删|不去|改去|想去|要去|去掉|只去|景点|下雨|室内|室外|多加|少走|博物馆",
            latest,
        )
    ):
        days = plan["days"]
        if len(days) == count and all(
            isinstance(d, dict) and d.get("stops") for d in days
        ):
            for i in targets:
                day = days[i - 1]
                stops = [dict(s) for s in day["stops"] if isinstance(s, dict)]
                _retime(stops, start_at)
                patch["days"].append(
                    {"day": i, "theme": day.get("theme"), "stops": stops}
                )
            scope = "、".join(f"第{i}天" for i in targets)
            return {
                "answer": f"{scope}改为 {start_at // 60:02d}:{start_at % 60:02d} 出发，按原顺序调整了后面的时间。",
                "plan": patch,
            }
    n = _search(
        rf"(?:每天|每日|只去|只玩|安排|保留)(?:只去|最多|不超过)?\s*({NUMBER})\s*(?:站|个)",
        text,
    )
    n = min(8, n)
    pace = str(preferences.get("pace") or "")
    slow = re.search("轻松|别太赶|慢|少走|爸妈|老人", text + pace)
    limit = n or (2 if slow else 3)
    local = NEARBY.get(city.removesuffix("市"), [])
    groups = [s for s in local if any(k in text for k in s.split("、"))]
    groups.extend(s for s in local if s not in groups)
    hints = (
        {f"第{i}天": groups[i - 1] for i in targets if i <= len(groups)}
        if not previous
        else {}
    )
    reserved = {
        s["name"]
        for i, day in enumerate(plan.get("days", []), 1)
        if i not in targets and i <= count and isinstance(day, dict)
        for s in day.get("stops", [])
        if isinstance(s, dict) and isinstance(s.get("name"), str)
    }
    indoor = re.search("室内|下雨|雨天|只逛博物馆", latest) or (
        previous and "博物馆" in latest
    )
    if re.search("不要室内|不去博物馆|不想去博物馆", latest):
        indoor = False
    candidates = [
        s for s in MUSEUMS.get(city.removesuffix("市"), []) if s not in reserved
    ]
    if indoor:
        hints = {}
    schema = {}
    for pos, i in enumerate(targets):
        options = candidates[pos :: len(targets)] if indoor else []
        names = (
            {"type": "string", "enum": options}
            if options and len(options) >= (n or 1)
            else TEXT
        )
        schema[f"第{i}天"] = {
            "type": "array",
            "minItems": n or 1,
            "maxItems": limit,
            "items": _object(time=TEXT, name=names, note=TEXT),
        }
    guide = (
        "你是当地导游。只生成指定各天，每天分区游玩，景点不重复，不写车站、酒店。每站time为24小时制HH:MM，"
        "name是真实可导航景点名，note是20字内的玩法或交通建议。不要编造车次和价格。优先保留用户指定的地点。"
        "已有草稿只改用户要求的部分。answer只写一两句简短理由，不复述行程。"
    )
    brief = json.dumps(
        {
            "目的地": city,
            "天数": count,
            "分区参考": hints,
            "只生成": list(schema),
            "其他天已安排，请避开": sorted(reserved),
            "每天最多站数": limit,
            "最新要求": latest,
        },
        ensure_ascii=False,
    )
    result = await _ask(
        model, guide, context + "\n" + brief, _object(**schema, answer=TEXT)
    )
    used = set(reserved)
    for i in targets:
        stops = []
        for item in result.get(f"第{i}天", []):
            name = item["name"].strip()
            if name and name not in used:
                used.add(name)
                stops.append(item)
        if not stops:
            raise ProviderError(
                "ai_invalid_json", 422, "这次路线有重复或遗漏，请再试一次。"
            )
        _retime(stops, start_at)
        patch["days"].append({"day": i, "stops": stops, "theme": ""})
    return {"answer": result.get("answer"), "plan": patch}
