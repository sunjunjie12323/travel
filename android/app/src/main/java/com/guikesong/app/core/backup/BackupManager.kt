package com.guikesong.app.core.backup

import android.content.Context
import android.net.Uri
import com.guikesong.app.data.local.AppDatabase
import com.guikesong.app.data.local.PersonTag
import com.guikesong.app.data.local.Province
import com.guikesong.app.data.local.Sticker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/** 导出/恢复备份（§7.2：zip = 视频等文件 + Room 数据 JSON；换机恢复含排版与标签） */
object BackupManager {

    suspend fun export(context: Context, db: AppDatabase, target: Uri): Boolean =
        withContext(Dispatchers.IO) {
            runCatching {
                val stickers = db.stickerDao().observeAll().first()
                val provinces = db.provinceDao().observeAll().first()
                val tags = db.personTagDao().observeTop().first()

                context.contentResolver.openOutputStream(target)?.use { os ->
                    ZipOutputStream(os.buffered()).use { zip ->
                        zip.putNextEntry(ZipEntry("data.json"))
                        zip.write(buildDataJson(provinces, stickers, tags).toString().toByteArray())
                        zip.closeEntry()

                        stickers.forEach { s ->
                            listOfNotNull(s.videoPath, s.keyframePath, s.cutoutPath, s.thumbPath)
                                .filter { it.isNotBlank() }
                                .forEach { rel ->
                                    val f = File(context.filesDir, rel)
                                    if (f.exists()) {
                                        zip.putNextEntry(ZipEntry("files/$rel"))
                                        f.inputStream().use { it.copyTo(zip) }
                                        zip.closeEntry()
                                    }
                                }
                        }
                    }
                } ?: return@runCatching false
                true
            }.getOrDefault(false)
        }

    suspend fun import(context: Context, db: AppDatabase, source: Uri): Boolean =
        withContext(Dispatchers.IO) {
            runCatching {
                var dataJson: JSONObject? = null
                context.contentResolver.openInputStream(source)?.use { ins ->
                    ZipInputStream(ins.buffered()).use { zip ->
                        var entry = zip.nextEntry
                        while (entry != null) {
                            when {
                                entry.name == "data.json" ->
                                    dataJson = JSONObject(zip.readBytes().toString(Charsets.UTF_8))
                                entry.name.startsWith("files/") -> {
                                    val rel = entry.name.removePrefix("files/")
                                    val out = File(context.filesDir, rel)
                                    out.parentFile?.mkdirs()
                                    out.outputStream().use { zip.copyTo(it) }
                                }
                            }
                            zip.closeEntry()
                            entry = zip.nextEntry
                        }
                    }
                }
                val data = dataJson ?: return@runCatching false

                data.optJSONArray("provinces")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val o = arr.getJSONObject(i)
                        db.provinceDao().upsert(
                            Province(
                                id = o.getString("id"),
                                name = o.getString("name"),
                                firstVisitAt = o.getLong("firstVisitAt"),
                                sortOrder = o.getInt("sortOrder"),
                                coverColor = if (o.isNull("coverColor")) null else o.getInt("coverColor"),
                            )
                        )
                    }
                }
                data.optJSONArray("stickers")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        db.stickerDao().insert(stickerFromJson(arr.getJSONObject(i)))
                    }
                }
                data.optJSONArray("personTags")?.let { arr ->
                    for (i in 0 until arr.length()) {
                        val o = arr.getJSONObject(i)
                        db.personTagDao().upsert(PersonTag(o.getString("name"), o.getInt("useCount")))
                    }
                }
                true
            }.getOrDefault(false)
        }

    private fun buildDataJson(
        provinces: List<Province>,
        stickers: List<Sticker>,
        tags: List<PersonTag>,
    ): JSONObject {
        val root = JSONObject()
        root.put("version", 1)
        root.put("provinces", JSONArray().also { arr ->
            provinces.forEach { p ->
                arr.put(JSONObject().apply {
                    put("id", p.id)
                    put("name", p.name)
                    put("firstVisitAt", p.firstVisitAt)
                    put("sortOrder", p.sortOrder)
                    put("coverColor", p.coverColor ?: JSONObject.NULL)
                })
            }
        })
        root.put("stickers", JSONArray().also { arr ->
            stickers.forEach { s -> arr.put(stickerToJson(s)) }
        })
        root.put("personTags", JSONArray().also { arr ->
            tags.forEach { t ->
                arr.put(JSONObject().apply {
                    put("name", t.name)
                    put("useCount", t.useCount)
                })
            }
        })
        return root
    }

    private fun stickerToJson(s: Sticker) = JSONObject().apply {
        put("id", s.id); put("videoPath", s.videoPath); put("keyframePath", s.keyframePath)
        put("cutoutPath", s.cutoutPath ?: JSONObject.NULL); put("thumbPath", s.thumbPath)
        put("provinceId", s.provinceId); put("visitId", s.visitId ?: JSONObject.NULL)
        put("city", s.city ?: JSONObject.NULL); put("placeDetail", s.placeDetail ?: JSONObject.NULL)
        put("latitude", s.latitude ?: JSONObject.NULL); put("longitude", s.longitude ?: JSONObject.NULL)
        put("takenAt", s.takenAt); put("personTags", s.personTags); put("message", s.message)
        put("styleId", s.styleId); put("pageNo", s.pageNo)
        put("posX", s.posX.toDouble()); put("posY", s.posY.toDouble())
        put("rotation", s.rotation.toDouble()); put("scale", s.scale.toDouble())
        put("isFavorite", s.isFavorite); put("showcaseX", s.showcaseX?.toDouble() ?: JSONObject.NULL)
        put("placed", s.placed)
        put("showcaseY", s.showcaseY?.toDouble() ?: JSONObject.NULL)
        put("muted", s.muted); put("privateOnly", s.privateOnly)
        put("poiId", s.poiId ?: JSONObject.NULL); put("regionCode", s.regionCode ?: JSONObject.NULL)
        put("deletedAt", s.deletedAt ?: JSONObject.NULL)
    }

    private fun stickerFromJson(o: JSONObject) = Sticker(
        id = o.getString("id"),
        videoPath = o.getString("videoPath"),
        keyframePath = o.getString("keyframePath"),
        cutoutPath = o.optStringOrNull("cutoutPath"),
        thumbPath = o.getString("thumbPath"),
        provinceId = o.getString("provinceId"),
        visitId = o.optStringOrNull("visitId"),
        city = o.optStringOrNull("city"),
        placeDetail = o.optStringOrNull("placeDetail"),
        latitude = o.optDoubleOrNull("latitude"),
        longitude = o.optDoubleOrNull("longitude"),
        takenAt = o.getLong("takenAt"),
        personTags = o.optString("personTags", "[]"),
        message = o.optString("message", ""),
        styleId = o.optInt("styleId", 0),
        pageNo = o.optInt("pageNo", 0),
        posX = o.optDouble("posX", 0.5).toFloat(),
        posY = o.optDouble("posY", 0.5).toFloat(),
        rotation = o.optDouble("rotation", 0.0).toFloat(),
        scale = o.optDouble("scale", 1.0).toFloat(),
        isFavorite = o.optBoolean("isFavorite", false),
        placed = o.optBoolean("placed", true),
        showcaseX = o.optDoubleOrNull("showcaseX")?.toFloat(),
        showcaseY = o.optDoubleOrNull("showcaseY")?.toFloat(),
        muted = o.optBoolean("muted", false),
        privateOnly = o.optBoolean("privateOnly", false),
        poiId = o.optStringOrNull("poiId"),
        regionCode = o.optStringOrNull("regionCode"),
        deletedAt = if (o.isNull("deletedAt")) null else o.getLong("deletedAt"),
    )

    private fun JSONObject.optStringOrNull(key: String): String? =
        if (isNull(key)) null else getString(key)

    private fun JSONObject.optDoubleOrNull(key: String): Double? =
        if (isNull(key)) null else getDouble(key)
}
