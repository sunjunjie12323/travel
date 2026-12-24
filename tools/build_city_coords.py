"""生成 web/city_coords.py：给 cities.CITIES 里的每个城市名查一次中心坐标。

「抬眼看看」需要知道"这个坐标在哪座城市"才能去飞猪检索。浏览器的行政区地图只认到省级，
所以服务端要有一份离线的坐标对照表。数据源是 Open-Meteo 地理编码（免密钥），
只在新增城市后手动跑一次；运行时不依赖它：
    python tools/build_city_coords.py

收录规则 —— 宁可不收，也不认错：
- 用拼音查。直接拿中文短名查，排在前面的是各地的同名村（「唐山」先返回四川、湖北、山东的村子）
- 省份必须对得上才收（直辖市看 admin1，港澳台看国家地区代码；别名见 ALIASES）
- 同省有多个候选时，依次看：
    1. 居民点里有人口过十万的，取人口最多的那一个。真城市在库里有人口，同名的村、镇没有
    2. 没有十万人口以上的条目（小城、县城乡镇）：取所在地级区划以这座城命名的（舟山市的舟山、
       湘西州的吉首），再按行政级别、人口排
    「条目名和这座城一样」只用来裁决平手：同省同名的村镇太多，普洱、舟山都被它带偏过
- 对不上的不收；库里没有可信条目的，用 MANUAL 里人工核过的坐标
- 逐条的来源明细写在 scratch/city_coords_review.txt；tools/webprobe/ai_travel_agent.cjs
  会再用前端的省界地图把每座城对一遍
- 每个关键词查到的原始条目缓存在 scratch/geocode_raw_cache.json：调上面的规则不必再联网，
  只有新增城市才会补查
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))

API = "https://geocoding-api.open-meteo.com/v1/search"
RAW = ROOT / "scratch" / "geocode_raw_cache.json"
REVIEW = ROOT / "scratch" / "city_coords_review.txt"
# 库里人口过十万，才把它当作"这就是那座城"的证据
BIG_CITY = 100_000
# 中国范围内的经纬度：纬度下限/上限、经度下限/上限
BOUNDS = (18.0, 54.0, 73.0, 136.0)
PAUSE_SECONDS = 0.25
TRIES = 3
REGION_CODES = {"HK": "香港", "MO": "澳门", "TW": "台湾"}
AUTONOMOUS = ("内蒙古", "广西", "宁夏", "新疆", "西藏")

# 城市名的拼音写法（与地理编码库的英文条目一致）
PINYIN = {
    "北京": "Beijing", "上海": "Shanghai", "天津": "Tianjin", "重庆": "Chongqing",
    "石家庄": "Shijiazhuang", "唐山": "Tangshan", "秦皇岛": "Qinhuangdao", "保定": "Baoding", "承德": "Chengde", "邯郸": "Handan",
    "太原": "Taiyuan", "大同": "Datong", "平遥": "Pingyao", "临汾": "Linfen", "运城": "Yuncheng",
    "呼和浩特": "Hohhot", "包头": "Baotou", "赤峰": "Chifeng", "通辽": "Tongliao", "鄂尔多斯": "Ordos",
    "呼伦贝尔": "Hulunbuir", "满洲里": "Manzhouli",
    "沈阳": "Shenyang", "大连": "Dalian", "丹东": "Dandong", "锦州": "Jinzhou", "营口": "Yingkou", "盘锦": "Panjin",
    "长春": "Changchun", "吉林": "Jilin", "延吉": "Yanji", "通化": "Tonghua", "白山": "Baishan",
    "哈尔滨": "Harbin", "齐齐哈尔": "Qiqihar", "牡丹江": "Mudanjiang", "大庆": "Daqing", "伊春": "Yichun", "漠河": "Mohe",
    "南京": "Nanjing", "无锡": "Wuxi", "徐州": "Xuzhou", "常州": "Changzhou", "苏州": "Suzhou", "南通": "Nantong",
    "连云港": "Lianyungang", "淮安": "Huai'an", "盐城": "Yancheng", "扬州": "Yangzhou", "镇江": "Zhenjiang", "泰州": "Taizhou",
    "杭州": "Hangzhou", "宁波": "Ningbo", "温州": "Wenzhou", "嘉兴": "Jiaxing", "湖州": "Huzhou", "绍兴": "Shaoxing",
    "金华": "Jinhua", "衢州": "Quzhou", "舟山": "Zhoushan", "台州": "Taizhou", "丽水": "Lishui",
    "合肥": "Hefei", "芜湖": "Wuhu", "黄山": "Huangshan", "安庆": "Anqing", "宣城": "Xuancheng", "六安": "Lu'an", "马鞍山": "Ma'anshan",
    "福州": "Fuzhou", "厦门": "Xiamen", "泉州": "Quanzhou", "漳州": "Zhangzhou", "莆田": "Putian", "武夷山": "Wuyishan",
    "龙岩": "Longyan", "宁德": "Ningde",
    "南昌": "Nanchang", "景德镇": "Jingdezhen", "九江": "Jiujiang", "赣州": "Ganzhou", "上饶": "Shangrao", "婺源": "Wuyuan",
    "宜春": "Yichun", "吉安": "Ji'an",
    "济南": "Jinan", "青岛": "Qingdao", "淄博": "Zibo", "烟台": "Yantai", "威海": "Weihai", "泰安": "Tai'an", "曲阜": "Qufu",
    "日照": "Rizhao", "临沂": "Linyi", "潍坊": "Weifang", "济宁": "Jining",
    "郑州": "Zhengzhou", "开封": "Kaifeng", "洛阳": "Luoyang", "安阳": "Anyang", "新乡": "Xinxiang", "焦作": "Jiaozuo",
    "许昌": "Xuchang", "南阳": "Nanyang", "信阳": "Xinyang",
    "武汉": "Wuhan", "黄石": "Huangshi", "十堰": "Shiyan", "宜昌": "Yichang", "襄阳": "Xiangyang", "荆州": "Jingzhou",
    "荆门": "Jingmen", "孝感": "Xiaogan", "黄冈": "Huanggang", "咸宁": "Xianning", "恩施": "Enshi", "神农架": "Shennongjia",
    "长沙": "Changsha", "株洲": "Zhuzhou", "湘潭": "Xiangtan", "衡阳": "Hengyang", "岳阳": "Yueyang", "常德": "Changde",
    "张家界": "Zhangjiajie", "益阳": "Yiyang", "郴州": "Chenzhou", "怀化": "Huaihua", "湘西": "Xiangxi", "韶山": "Shaoshan",
    "广州": "Guangzhou", "深圳": "Shenzhen", "珠海": "Zhuhai", "汕头": "Shantou", "佛山": "Foshan", "江门": "Jiangmen",
    "湛江": "Zhanjiang", "肇庆": "Zhaoqing", "惠州": "Huizhou", "梅州": "Meizhou", "东莞": "Dongguan", "潮州": "Chaozhou",
    "清远": "Qingyuan", "阳江": "Yangjiang",
    "南宁": "Nanning", "柳州": "Liuzhou", "桂林": "Guilin", "阳朔": "Yangshuo", "北海": "Beihai", "钦州": "Qinzhou",
    "百色": "Baise", "崇左": "Chongzuo",
    "三亚": "Sanya", "万宁": "Wanning", "文昌": "Wenchang",
    "成都": "Chengdu", "绵阳": "Mianyang", "德阳": "Deyang", "乐山": "Leshan", "宜宾": "Yibin", "泸州": "Luzhou",
    "自贡": "Zigong", "遂宁": "Suining", "南充": "Nanchong", "达州": "Dazhou", "雅安": "Ya'an", "西昌": "Xichang",
    "稻城": "Daocheng", "康定": "Kangding", "都江堰": "Dujiangyan",
    "贵阳": "Guiyang", "遵义": "Zunyi", "安顺": "Anshun", "毕节": "Bijie", "铜仁": "Tongren", "凯里": "Kaili",
    "都匀": "Duyun", "兴义": "Xingyi", "荔波": "Libo", "镇远": "Zhenyuan", "赤水": "Chishui",
    "昆明": "Kunming", "大理": "Dali", "丽江": "Lijiang", "曲靖": "Qujing", "玉溪": "Yuxi", "楚雄": "Chuxiong",
    "普洱": "Pu'er", "西双版纳": "Xishuangbanna", "香格里拉": "Shangri-La", "腾冲": "Tengchong", "泸沽湖": "Lugu Lake",
    "拉萨": "Lhasa", "日喀则": "Shigatse", "林芝": "Nyingchi",
    "西安": "Xi'an", "咸阳": "Xianyang", "宝鸡": "Baoji", "渭南": "Weinan", "延安": "Yan'an", "汉中": "Hanzhong", "安康": "Ankang",
    "兰州": "Lanzhou", "敦煌": "Dunhuang", "张掖": "Zhangye", "酒泉": "Jiuquan", "嘉峪关": "Jiayuguan", "天水": "Tianshui",
    "甘南": "Gannan",
    "西宁": "Xining", "格尔木": "Golmud",
    "银川": "Yinchuan", "中卫": "Zhongwei",
    "乌鲁木齐": "Urumqi", "喀什": "Kashgar", "伊犁": "Yining", "吐鲁番": "Turpan", "阿勒泰": "Altay", "克拉玛依": "Karamay",
    "香港": "Hong Kong", "澳门": "Macao", "台北": "Taipei", "台中": "Taichung", "台南": "Tainan", "高雄": "Kaohsiung",
    "花莲": "Hualien",
}

# 库里要用别的名字才查得到、而且省份对得上的（括号里是查到的条目）
ALIASES = {
    "甘南": "Hezuo",     # 合作市，甘南州府：直接查「甘南」首位是黑龙江的甘南县
    "伊犁": "Ghulja",    # 伊宁市：直接查「Ili」全是菲律宾、印尼的同名地
    "湘西": "Jishou",    # 吉首市，湘西州府：直接查「Xiangxi」省份对得上的只有湘乡市
    "益阳": "Heshan",    # 赫山区，益阳主城区：直接查「Yiyang」查到的是常宁的宜阳
    "日喀则": "Xigaze",  # 直接查 Shigatse / Rikaze 只有和平机场，离市区四十多公里
    "腾冲": "Tengyue",   # 腾越街道，腾冲市政府所在地：直接查 Tengchong 只有机场
    "神农架": "Songbai", # 松柏镇，神农架林区所在地：直接查 Shennongjia 只有机场
    "泸沽湖": "Luguhu",  # 英文 Lugu Lake 查不到
}
# 川滇交界这类跨省的地方：这几个省都算对得上
ALSO_IN = {"泸沽湖": ("云南", "四川")}

# 库里没有可信条目的，用人工核过的坐标（县/市城区中心）：
# - 平遥：库里的「平遥县」经度写成 112.18，实际在 111.75 附近
# - 荔波：库里没有国内条目
# - 稻城：库里那条省份字段是错的（写着江苏）
MANUAL = {
    "平遥": (37.1910, 111.7540),   # 平遥古城
    "荔波": (25.4125, 107.8850),   # 荔波县城
    "稻城": (29.0379, 100.2974),   # 稻城县城
}

# 没有人口过十万的条目时用的行政级别先后：地级、县级行政区与其政府驻地排前，普通村镇排后
ADMIN_RANK = {
    "ADM2": 0, "ADM3": 0, "ADM4": 0,
    "PPLA": 1, "PPLA2": 1, "PPLC": 1,
    "PPLA3": 2, "PPLA4": 3, "PPL": 4,
}

_raw: dict | None = None
_raw_dirty = False


def read_cities_with_province():
    """按源文件里的分组注释（# 浙江、# 直辖市 …）读出 [(省, 城)]，保持原顺序。"""
    province = ""
    pairs = []
    source = (ROOT / "web" / "cities.py").read_text(encoding="utf-8")
    body = source[source.index("CITIES = ("):source.index("PROVINCES = (")]
    for line in body.splitlines():
        comment = re.match(r"\s*#\s*(\S+)", line)
        if comment:
            province = comment.group(1)
            continue
        for name in re.findall(r'"([^"]+)"', line):
            pairs.append((province, name))
    return pairs


def fetch(keyword: str) -> list[dict]:
    """问一次地理编码接口，只留中国范围内的结果，每条带省份、地级区划、地名、行政级别与人口。"""
    query = urllib.parse.urlencode({"name": keyword, "count": 10, "language": "zh", "format": "json"})
    request = urllib.request.Request(API + "?" + query, headers={"User-Agent": "guikesong-city-coords/1.0"})
    last_error: Exception | None = None
    for attempt in range(TRIES):
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.loads(response.read().decode("utf-8"))
            break
        except Exception as error:  # 网络抖动：稍等再试，三次都不行才放弃
            last_error = error
            time.sleep(1.5 * (attempt + 1))
    else:
        raise RuntimeError(str(last_error)[:80])

    out = []
    for item in data.get("results") or []:
        lat, lng = float(item.get("latitude") or 0), float(item.get("longitude") or 0)
        if not (BOUNDS[0] <= lat <= BOUNDS[1] and BOUNDS[2] <= lng <= BOUNDS[3]):
            continue
        out.append({
            "lat": lat, "lng": lng,
            "admin1": str(item.get("admin1") or ""),
            "admin2": str(item.get("admin2") or ""),
            "name": str(item.get("name") or ""),
            "code": str(item.get("country_code") or ""),
            "feature": str(item.get("feature_code") or ""),
            "population": item.get("population") if isinstance(item.get("population"), (int, float)) else 0,
        })
    time.sleep(PAUSE_SECONDS)
    return out


def lookup(keyword: str) -> list[dict]:
    """这个关键词的原始条目。查过一次就落在 scratch 里，之后再调规则不用联网。"""
    global _raw, _raw_dirty
    if _raw is None:
        if RAW.exists():
            try:
                _raw = json.loads(RAW.read_text(encoding="utf-8"))
            except ValueError:
                _raw = {}
        else:
            _raw = {}
        if not isinstance(_raw, dict):
            _raw = {}
    if keyword not in _raw:
        _raw[keyword] = fetch(keyword)
        _raw_dirty = True
    return _raw[keyword]


def province_ok(label: str, name: str, admin1: str, code: str) -> bool:
    """这条结果是不是在源文件给它归的那个省/直辖市/地区里。"""
    if label == "直辖市":
        return admin1.rstrip("市") == name
    if label == "港澳台":
        return (code == "HK" and name == "香港") or (code == "MO" and name == "澳门") or code == "TW"
    if name in ALSO_IN:
        return any(part in admin1 for part in ALSO_IN[name])
    if label in AUTONOMOUS:
        return admin1.startswith(label)
    return label in admin1


def kind_rank(feature: str) -> int:
    """0 = 居民点或行政区，1 = 机场、岛屿这类非居民点，2 = 省级条目本身。"""
    if feature == "ADM1":
        return 2
    return 0 if feature.startswith("PPL") or feature in ("ADM2", "ADM3", "ADM4") else 1


def admin_rank(feature: str) -> int:
    return ADMIN_RANK.get(feature, 4)


def seat_of(item: dict, name: str) -> bool:
    """这条是不是"以这座城命名的地级区划"里的条目（舟山市里的舟山、湘西州里的吉首）。"""
    return name not in ALSO_IN and name in item["admin2"]


def tie_break(item: dict, name: str) -> tuple:
    """平手时：条目名就是这座城的优先，再按人口从多到少。"""
    return (0 if item["name"].startswith(name) else 1, -item["population"])


def pick(results: list[dict], label: str, name: str) -> dict | None:
    """省份对得上的候选里挑出这座城的中心，挑不出可信的就返回 None。"""
    ok = [item for item in results if province_ok(label, name, item["admin1"], item["code"])]
    if not ok:
        return None
    kind = min(kind_rank(item["feature"]) for item in ok)
    same = [item for item in ok if kind_rank(item["feature"]) == kind]
    big = [item for item in same if item["population"] >= BIG_CITY]
    if big:
        return min(big, key=lambda item: (-item["population"],) + tie_break(item, name))
    return min(same, key=lambda item: (0 if seat_of(item, name) else 1, admin_rank(item["feature"])) + tie_break(item, name))


def main() -> int:
    pairs = read_cities_with_province()
    missing_pinyin = [name for _, name in pairs if name not in PINYIN]
    if missing_pinyin:
        print("PINYIN 里缺这些城市的拼音写法：" + "、".join(missing_pinyin))
        return 1

    global _raw_dirty
    rows, manual_used, missing = [], [], []
    for label, name in pairs:
        found, failed = None, ""
        for keyword in dict.fromkeys((ALIASES.get(name) or PINYIN[name], PINYIN[name], name)):
            try:
                found = pick(lookup(keyword), label, name)
            except RuntimeError as error:
                failed = str(error)
            if found:
                break
        if found:
            rows.append((name, found["lat"], found["lng"], label,
                         "%s｜%s｜%s｜%s｜人口 %s" % (found["admin1"], found["admin2"] or "—", found["name"], found["feature"], found["population"] or "不详")))
        elif name in MANUAL:
            rows.append((name, MANUAL[name][0], MANUAL[name][1], label, "人工坐标"))
            manual_used.append(name)
        else:
            missing.append(name)
            if failed:
                print("  %s  查询失败：%s" % (name, failed))
    if _raw_dirty:
        RAW.parent.mkdir(parents=True, exist_ok=True)
        RAW.write_text(json.dumps(_raw, ensure_ascii=False), encoding="utf-8", newline="\n")

    lines = [
        '"""城市中心坐标：给「抬眼看看」做"坐标 → 城市"的反查。',
        "",
        "数据来源：Open-Meteo 地理编码（https://geocoding-api.open-meteo.com/v1/search，language=zh），",
        "按 cities.CITIES 逐个用拼音查询，只收省份对得上的结果（同省有多个候选时取人口最多的居民点）；",
        "个别查不到的用人工核过的坐标。由 tools/build_city_coords.py 生成，请勿手改；",
        "新增城市后重新运行该脚本即可。运行时不访问任何外部服务。",
        '"""',
        "",
        "# 城市名: (纬度, 经度)",
        "CITY_COORDS = {",
    ]
    last_label = None
    for name, lat, lng, label, _detail in rows:
        if label != last_label:
            lines.append("    # " + label)
            last_label = label
        lines.append('    "%s": (%.4f, %.4f),' % (name, lat, lng))
    lines.extend(["}", "", ""])
    (ROOT / "web" / "city_coords.py").write_text("\n".join(lines), encoding="utf-8", newline="\n")

    # 逐条的来源明细，留档备查：每个坐标是库里的哪一条
    review = ["%-8s %-8s %-22s %s" % ("城市", "分组", "坐标", "库里的条目：省份｜地级区划｜地名｜级别｜人口")]
    for name, lat, lng, label, detail in rows:
        review.append("%-8s %-8s %-22s %s" % (name, label, "(%.4f, %.4f)" % (lat, lng), detail))
    REVIEW.write_text("\n".join(review) + "\n", encoding="utf-8", newline="\n")

    print("写入 %d/%d 座城市 -> web/city_coords.py（人工坐标 %d 座：%s）"
          % (len(rows), len(pairs), len(manual_used), "、".join(manual_used) or "无"))
    if missing:
        print("没收 %d 个：%s" % (len(missing), "、".join(missing)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
