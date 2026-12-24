package com.guikesong.app.core.geo

import android.content.Context
import org.json.JSONArray
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * 收录点位（§3.5 地点一句话）：assets/pois.json 内置离线包。
 * 首批 ~200 个贵州 5A/4A 景区、非遗村寨、古镇、红色景点，官方口径文案。
 * 文件缺失时静默为空（不影响任何主流程）。
 */
object PoiRepository {

    data class Poi(
        val id: String,
        val name: String,
        val type: String,
        val regionCode: String?,
        val oneLiner: String,
        val detail: String,
        val lat: Double,
        val lng: Double,
        val radius: Int,
    )

    @Volatile
    private var cache: List<Poi>? = null

    fun load(context: Context): List<Poi> {
        cache?.let { return it }
        val list = runCatching {
            val json = context.assets.open("pois.json").bufferedReader().use { it.readText() }
            val arr = JSONArray(json)
            (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                Poi(
                    id = o.getString("id"),
                    name = o.getString("name"),
                    type = o.optString("type", "景区"),
                    regionCode = o.optString("regionCode").ifBlank { null },
                    oneLiner = o.optString("oneLiner", ""),
                    detail = o.optString("detail", ""),
                    lat = o.getDouble("lat"),
                    lng = o.getDouble("lng"),
                    radius = o.optInt("radius", 500),
                )
            }
        }.getOrDefault(emptyList())
        cache = list
        return list
    }

    /** 定位半径命中（默认 500m），返回最近的一个 */
    fun hit(context: Context, lat: Double, lng: Double): Poi? =
        load(context)
            .map { it to distanceMeters(lat, lng, it.lat, it.lng) }
            .filter { (poi, d) -> d <= poi.radius }
            .minByOrNull { it.second }?.first

    private fun distanceMeters(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
        val r = 6371000.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLng = Math.toRadians(lng2 - lng1)
        val a = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
            sin(dLng / 2) * sin(dLng / 2)
        return 2 * r * atan2(sqrt(a), sqrt(1 - a))
    }
}
