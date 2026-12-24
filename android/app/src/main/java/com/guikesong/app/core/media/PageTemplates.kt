package com.guikesong.app.core.media

/** 贴纸在页面上的归一化槽位（§3.3：每页 2~4 张，5 套模板随机轮换，错落不网格） */
data class Slot(val x: Float, val y: Float, val rotation: Float, val scale: Float)

object PageTemplates {
    val templates: List<List<Slot>> = listOf(
        listOf(
            Slot(0.30f, 0.28f, -3f, 1.00f),
            Slot(0.68f, 0.52f, 2f, 0.92f),
            Slot(0.32f, 0.76f, 1f, 0.85f),
        ),
        listOf(
            Slot(0.62f, 0.24f, 2.5f, 0.95f),
            Slot(0.30f, 0.50f, -2f, 1.05f),
            Slot(0.66f, 0.78f, -1.5f, 0.88f),
        ),
        listOf(
            Slot(0.35f, 0.22f, 1.5f, 0.90f),
            Slot(0.65f, 0.45f, -2.5f, 1.00f),
            Slot(0.30f, 0.70f, 2f, 0.95f),
            Slot(0.62f, 0.86f, -1f, 0.80f),
        ),
        listOf(
            Slot(0.50f, 0.30f, -2f, 1.10f),
            Slot(0.36f, 0.72f, 2.5f, 0.95f),
        ),
        listOf(
            Slot(0.32f, 0.26f, 2f, 0.88f),
            Slot(0.66f, 0.40f, -1.5f, 1.02f),
            Slot(0.40f, 0.66f, 1f, 0.93f),
            Slot(0.70f, 0.82f, -2.5f, 0.85f),
        ),
    )

    /** 第 index 张贴纸（章节内序号）落在第几页、哪个槽位 */
    fun locate(index: Int): Triple<Int, Slot, Int> {
        val perPage = 4
        val pageNo = index / perPage
        val templateIndex = pageNo % templates.size
        val slot = templates[templateIndex][index % templates[templateIndex].size]
        return Triple(pageNo, slot, templateIndex)
    }
}
