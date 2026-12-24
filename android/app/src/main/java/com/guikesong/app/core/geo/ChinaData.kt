package com.guikesong.app.core.geo

/** 34 个省级行政区（§3.3：直辖市同级；地图合规红线见 §3.4） */
object ChinaProvinces {
    data class Info(val id: String, val name: String, val regionCode: String?)

    val all: List<Info> = listOf(
        Info("beijing", "北京", null),
        Info("tianjin", "天津", null),
        Info("hebei", "河北", null),
        Info("shanxi", "山西", null),
        Info("neimenggu", "内蒙古", null),
        Info("liaoning", "辽宁", null),
        Info("jilin", "吉林", null),
        Info("heilongjiang", "黑龙江", null),
        Info("shanghai", "上海", null),
        Info("jiangsu", "江苏", null),
        Info("zhejiang", "浙江", null),
        Info("anhui", "安徽", null),
        Info("fujian", "福建", null),
        Info("jiangxi", "江西", null),
        Info("shandong", "山东", null),
        Info("henan", "河南", null),
        Info("hubei", "湖北", null),
        Info("hunan", "湖南", null),
        Info("guangdong", "广东", null),
        Info("guangxi", "广西", null),
        Info("hainan", "海南", null),
        Info("chongqing", "重庆", null),
        Info("sichuan", "四川", null),
        Info("guizhou", "贵州", null),
        Info("yunnan", "云南", null),
        Info("xizang", "西藏", null),
        Info("shaanxi", "陕西", null),
        Info("gansu", "甘肃", null),
        Info("qinghai", "青海", null),
        Info("ningxia", "宁夏", null),
        Info("xinjiang", "新疆", null),
        Info("taiwan", "台湾", null),
        Info("xianggang", "香港", null),
        Info("aomen", "澳门", null),
    )

    fun nameOf(id: String): String = all.firstOrNull { it.id == id }?.name ?: id
    fun idOf(name: String): String? = all.firstOrNull { name.startsWith(it.name) }?.id
}

/** 贵州 9 市州（§3.4 贵州细颗粒版） */
object GuizhouRegions {
    data class Info(val code: String, val name: String)

    val all: List<Info> = listOf(
        Info("guiyang", "贵阳"),
        Info("zunyi", "遵义"),
        Info("qiandongnan", "黔东南"),
        Info("qiannan", "黔南"),
        Info("qianxinan", "黔西南"),
        Info("bijie", "毕节"),
        Info("tongren", "铜仁"),
        Info("anshun", "安顺"),
        Info("liupanshui", "六盘水"),
    )

    fun nameOf(code: String): String = all.firstOrNull { it.code == code }?.name ?: code
}
