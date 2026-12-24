package com.guikesong.app.data.trip

/**
 * 一次旅行（与 web 端 `Trip` 同一规则）。
 *
 * 产品主线是「一次旅行 → 一本书」，所以"旅行"必须是一等模型，而不是让用户手工建章节。
 * 规则：按拍摄时间排序，相邻两张间隔 ≤72 小时视为同一次旅行。
 * 这样用户什么都不用做，打开就已经是"这一次"。
 */
data class TripSummary(
    val title: String,
    val days: Int,
    val nights: Int,
    val count: Int,
    val cities: List<String>,
    val provinces: List<String>,
    val startAtMs: Long,
    val endAtMs: Long,
    val stickerIds: List<String>,
    val isCurrent: Boolean,
) {
    /** 副标题：`4 张 · 2 个地方`（与 web 的 Trip.subtitle 一致） */
    val subtitle: String
        get() {
            val parts = mutableListOf("$count 张")
            if (cities.size > 1) parts.add("${cities.size} 个地方")
            else if (cities.size == 1) parts.add(cities[0])
            return parts.joinToString(" · ")
        }
}

object TripAggregator {

    const val GAP_MS: Long = 72L * 60 * 60 * 1000
    private const val DAY_MS: Long = 24L * 60 * 60 * 1000
    private const val CURRENT_WINDOW_MS: Long = 7 * DAY_MS

    /** 聚合的最小输入，不依赖 Room 实体，便于测试与跨端复用 */
    data class Point(
        val id: String,
        val takenAtMs: Long,
        val province: String? = null,
        val city: String? = null,
    )

    /**
     * 把散装贴纸聚成若干次旅行，**最近的在前**。
     * @param nowMs 用于判定 isCurrent，默认当前时间
     */
    fun aggregate(points: List<Point>, nowMs: Long = System.currentTimeMillis()): List<TripSummary> {
        if (points.isEmpty()) return emptyList()
        val sorted = points.sortedBy { it.takenAtMs }

        data class Bucket(val items: MutableList<Point> = mutableListOf()) {
            var firstAt = Long.MAX_VALUE
            var lastAt = Long.MIN_VALUE
        }

        val buckets = mutableListOf<Bucket>()
        var cur: Bucket? = null
        for (p in sorted) {
            if (cur == null || p.takenAtMs - cur.lastAt > GAP_MS) {
                cur = Bucket().also { buckets.add(it) }
            }
            cur.items.add(p)
            cur.firstAt = minOf(cur.firstAt, p.takenAtMs)
            cur.lastAt = maxOf(cur.lastAt, p.takenAtMs)
        }

        val total = buckets.size
        return buckets.mapIndexed { idx, b ->
            val days = maxOf(1, ((b.lastAt - b.firstAt) / DAY_MS).toInt() + 1)
            val nights = maxOf(0, days - 1)
            val tally = LinkedHashMap<String, Int>()
            for (p in b.items) {
                val k = p.city?.takeIf { it.isNotBlank() } ?: p.province?.takeIf { it.isNotBlank() }
                if (k != null) tally[k] = (tally[k] ?: 0) + 1
            }
            val cities = tally.entries.sortedByDescending { it.value }.map { it.key }
            val provinces = b.items.mapNotNull { it.province?.takeIf { p -> p.isNotBlank() } }.distinct()
            val seq = total - idx
            val title = if (cities.isNotEmpty()) {
                val tail = if (nights > 0) "${days}天${nights}夜" else "${days}天"
                "${cities[0]} · $tail"
            } else {
                "第 $seq 次旅行"
            }
            TripSummary(
                title = title,
                days = days,
                nights = nights,
                count = b.items.size,
                cities = cities,
                provinces = provinces,
                startAtMs = b.firstAt,
                endAtMs = b.lastAt,
                stickerIds = b.items.map { it.id },
                isCurrent = (nowMs - b.lastAt) < CURRENT_WINDOW_MS,
            )
        }.reversed()
    }

    /** 最近一次旅行 = 首页要回答的"我现在在干嘛" */
    fun current(points: List<Point>, nowMs: Long = System.currentTimeMillis()): TripSummary? =
        aggregate(points, nowMs).firstOrNull()
}