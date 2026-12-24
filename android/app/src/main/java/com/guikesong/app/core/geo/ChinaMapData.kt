package com.guikesong.app.core.geo

import android.content.Context
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Region
import org.json.JSONObject

/**
 * 中国分省地图数据（§3.4）。
 * 当前为开发占位素材：assets/china_provinces.json（DataV 高德 GeoJSON，34 省级行政区完整）。
 * ⚠️ 合规红线：正式发布前必须替换为带审图号的标准地图素材（自然资源部标准地图服务），
 * 渲染与点亮逻辑无需改动，仅替换此文件并核对完整性。
 */
object ChinaMapData {

    data class ProvinceShape(
        val name: String,
        val provinceId: String?,
        val path: Path,          // 已归一化到 viewBox 坐标
        val bounds: RectF,
        val region: Region,      // 命中检测
    )

    data class MapModel(
        val shapes: List<ProvinceShape>,
        val viewWidth: Float,
        val viewHeight: Float,
    )

    @Volatile
    private var cache: MapModel? = null

    fun load(context: Context): MapModel? {
        cache?.let { return it }
        val model = runCatching {
            val json = context.assets.open("china_provinces.json").bufferedReader().use { it.readText() }
            parse(JSONObject(json))
        }.getOrNull()
        cache = model
        return model
    }

    private fun parse(root: JSONObject): MapModel {
        // 第一遍：求经纬度范围
        var minLon = Double.MAX_VALUE
        var maxLon = -Double.MAX_VALUE
        var minLat = Double.MAX_VALUE
        var maxLat = -Double.MAX_VALUE
        val features = root.getJSONArray("features")
        for (i in 0 until features.length()) {
            val geom = features.getJSONObject(i).getJSONObject("geometry")
            walkCoords(geom) { lon, lat ->
                if (lon < minLon) minLon = lon
                if (lon > maxLon) maxLon = lon
                if (lat < minLat) minLat = lat
                if (lat > maxLat) maxLat = lat
            }
        }
        // 等距圆柱投影，viewBox 宽 1000
        val viewW = 1000f
        val scale = viewW / (maxLon - minLon).toFloat()
        val viewH = ((maxLat - minLat) * scale).toFloat()

        val shapes = mutableListOf<ProvinceShape>()
        for (i in 0 until features.length()) {
            val f = features.getJSONObject(i)
            val name = f.getJSONObject("properties").getString("name")
            val path = Path()
            buildPath(f.getJSONObject("geometry"), minLon, maxLat, scale, path)
            val bounds = RectF()
            path.computeBounds(bounds, true)
            val clip = Region(0, 0, viewW.toInt() + 1, viewH.toInt() + 1)
            val region = Region().apply { setPath(path, clip) }
            shapes.add(
                ProvinceShape(
                    name = name,
                    provinceId = ChinaProvinces.idOf(normalizeName(name)),
                    path = path,
                    bounds = bounds,
                    region = region,
                )
            )
        }
        return MapModel(shapes, viewW, viewH)
    }

    /** GeoJSON 省名 → 文档省名（如「内蒙古自治区」→「内蒙古」） */
    private fun normalizeName(geoName: String): String =
        geoName.replace("特别行政区", "")
            .replace("维吾尔自治区", "")
            .replace("壮族自治区", "")
            .replace("回族自治区", "")
            .replace("自治区", "")
            .replace("省", "")
            .replace("市", "")

    private fun buildPath(geom: JSONObject, minLon: Double, maxLat: Double, scale: Float, path: Path) {
        val type = geom.getString("type")
        val coords = geom.getJSONArray("coordinates")
        if (type == "Polygon") {
            addPolygon(coords, minLon, maxLat, scale, path)
        } else if (type == "MultiPolygon") {
            for (p in 0 until coords.length()) {
                addPolygon(coords.getJSONArray(p), minLon, maxLat, scale, path)
            }
        }
    }

    private fun addPolygon(rings: org.json.JSONArray, minLon: Double, maxLat: Double, scale: Float, path: Path) {
        for (r in 0 until rings.length()) {
            val ring = rings.getJSONArray(r)
            for (c in 0 until ring.length()) {
                val pt = ring.getJSONArray(c)
                val x = ((pt.getDouble(0) - minLon) * scale).toFloat()
                val y = ((maxLat - pt.getDouble(1)) * scale).toFloat()
                if (c == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            path.close()
        }
    }

    private fun walkCoords(geom: JSONObject, onPoint: (Double, Double) -> Unit) {
        val type = geom.getString("type")
        val coords = geom.getJSONArray("coordinates")
        fun ring(r: org.json.JSONArray) {
            for (c in 0 until r.length()) {
                val pt = r.getJSONArray(c)
                onPoint(pt.getDouble(0), pt.getDouble(1))
            }
        }
        if (type == "Polygon") {
            for (r in 0 until coords.length()) ring(coords.getJSONArray(r))
        } else if (type == "MultiPolygon") {
            for (p in 0 until coords.length()) {
                val poly = coords.getJSONArray(p)
                for (r in 0 until poly.length()) ring(poly.getJSONArray(r))
            }
        }
    }
}
