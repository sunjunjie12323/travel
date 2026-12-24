package com.guikesong.app.data.repo

import android.content.Context
import com.guikesong.app.data.local.AppDatabase
import com.guikesong.app.data.local.PersonTag
import com.guikesong.app.data.local.Province
import com.guikesong.app.data.local.Sticker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.io.File

class StickerRepository(
    private val db: AppDatabase,
    private val context: Context,
) {
    private val stickerDao get() = db.stickerDao()
    private val provinceDao get() = db.provinceDao()
    private val personTagDao get() = db.personTagDao()

    fun observeProvinces(): Flow<List<Province>> = provinceDao.observeAll()
    fun observeAllStickers(): Flow<List<Sticker>> = stickerDao.observeAll()
    fun observeByProvince(provinceId: String): Flow<List<Sticker>> = stickerDao.observeByProvince(provinceId)
    fun observeFavorites(): Flow<List<Sticker>> = stickerDao.observeFavorites()
    fun observeDesk(): Flow<List<Sticker>> = stickerDao.observeDesk()

    suspend fun markPlaced(id: String, pageNo: Int, x: Float, y: Float) = withContext(Dispatchers.IO) {
        stickerDao.markPlaced(id, pageNo, x, y)
    }
    fun observeCountsByProvince() = stickerDao.observeCountsByProvince()
    fun observeCountsByRegion() = stickerDao.observeCountsByRegion()
    fun observeTopPersonTags() = personTagDao.observeTop()

    fun stickersDir(provinceId: String): File =
        File(context.filesDir, "stickers/$provinceId").apply { mkdirs() }

    suspend fun ensureProvince(provinceId: String, name: String) = withContext(Dispatchers.IO) {
        if (provinceDao.get(provinceId) == null) {
            provinceDao.upsert(
                Province(
                    id = provinceId,
                    name = name,
                    firstVisitAt = System.currentTimeMillis(),
                    sortOrder = provinceDao.count(),
                    coverColor = null,
                )
            )
        }
    }

    suspend fun insertSticker(sticker: Sticker) = withContext(Dispatchers.IO) {
        stickerDao.insert(sticker)
        parseTags(sticker.personTags).forEach { name ->
            val existing = personTagDao.get(name)
            personTagDao.upsert(PersonTag(name, (existing?.useCount ?: 0) + 1))
        }
    }

    suspend fun updateMessage(id: String, message: String) = withContext(Dispatchers.IO) {
        stickerDao.get(id)?.let { stickerDao.update(it.copy(message = message.take(200))) }
    }

    suspend fun updateStyle(id: String, styleId: Int) = withContext(Dispatchers.IO) {
        stickerDao.get(id)?.let { stickerDao.update(it.copy(styleId = styleId)) }
    }

    /**
     * 收藏 = 贴纸属性（§4.1），顺带给一个展示柜默认摆位。
     * 原实现把每张新收藏都钉在 (0.5, 0.4)，多张收藏在柜面上完全重叠；
     * 这里按「3 列错落 + 轻微抖动」铺开（§4.2 像宿舍床头的照片墙，不排成网格）。
     */
    suspend fun toggleFavorite(id: String) = withContext(Dispatchers.IO) {
        val current = stickerDao.get(id) ?: return@withContext
        if (current.isFavorite) {
            stickerDao.update(current.copy(isFavorite = false, showcaseX = null, showcaseY = null))
        } else {
            val index = stickerDao.favoriteCount()
            val col = index % 3
            val row = (index / 3) % 3
            val jitterX = (((index * 37) % 9) - 4) / 100f
            val jitterY = (((index * 53) % 7) - 3) / 100f
            stickerDao.update(
                current.copy(
                    isFavorite = true,
                    showcaseX = (0.22f + col * 0.28f + jitterX).coerceIn(0.08f, 0.92f),
                    showcaseY = (0.24f + row * 0.26f + jitterY).coerceIn(0.08f, 0.92f),
                )
            )
        }
    }

    /** 目录排序（§3.3 可拖动排序）：按给定 id 顺序重写 Province.sortOrder */
    suspend fun updateProvinceOrder(orderedIds: List<String>) = withContext(Dispatchers.IO) {
        orderedIds.forEachIndexed { index, provinceId ->
            val province = provinceDao.get(provinceId) ?: return@forEachIndexed
            if (province.sortOrder != index) provinceDao.updateSortOrder(provinceId, index)
        }
    }

    /**
     * 章节扉页底色（§3.3：背景 = 该章关键帧主色柔和均值）。
     * 每落一张贴纸就把该帧主色按 0.4 权重揉进 Province.coverColor，越拍越准。
     */
    suspend fun blendProvinceCoverColor(provinceId: String, sample: Int) = withContext(Dispatchers.IO) {
        val province = provinceDao.get(provinceId) ?: return@withContext
        val old = province.coverColor
        val mixed = if (old == null) sample else blendColor(old, sample, 0.4f)
        if (mixed != old) provinceDao.updateCoverColor(provinceId, mixed)
    }

    private fun blendColor(from: Int, to: Int, weight: Float): Int {
        val r = (((from shr 16) and 0xFF) * (1f - weight) + ((to shr 16) and 0xFF) * weight).toInt()
        val g = (((from shr 8) and 0xFF) * (1f - weight) + ((to shr 8) and 0xFF) * weight).toInt()
        val b = ((from and 0xFF) * (1f - weight) + (to and 0xFF) * weight).toInt()
        return android.graphics.Color.rgb(r.coerceIn(0, 255), g.coerceIn(0, 255), b.coerceIn(0, 255))
    }

    suspend fun toggleMuted(id: String) = withContext(Dispatchers.IO) {
        stickerDao.get(id)?.let { stickerDao.update(it.copy(muted = !it.muted)) }
    }

    suspend fun updateShowcasePosition(id: String, x: Float, y: Float) = withContext(Dispatchers.IO) {
        stickerDao.get(id)?.let { stickerDao.update(it.copy(showcaseX = x, showcaseY = y)) }
    }

    suspend fun updateLayout(id: String, pageNo: Int, x: Float, y: Float, rotation: Float, scale: Float) =
        withContext(Dispatchers.IO) {
            stickerDao.get(id)?.let {
                stickerDao.update(it.copy(pageNo = pageNo, posX = x, posY = y, rotation = rotation, scale = scale))
            }
        }

    /** 软删除进回收站（30 天） */
    suspend fun softDelete(id: String) = withContext(Dispatchers.IO) {
        stickerDao.softDelete(id, System.currentTimeMillis())
    }

    /** 清理 30 天前回收站内容与残留文件 */
    suspend fun purgeExpiredTrash() = withContext(Dispatchers.IO) {
        val before = System.currentTimeMillis() - 30L * 24 * 3600 * 1000
        stickerDao.expiredTrash(before).forEach { sticker ->
            listOfNotNull(sticker.videoPath, sticker.keyframePath, sticker.cutoutPath, sticker.thumbPath)
                .forEach { File(context.filesDir, it).delete() }
            stickerDao.purge(sticker.id)
        }
    }

    fun usedStorageBytes(): Long {
        fun walk(f: File): Long = when {
            !f.exists() -> 0L
            f.isFile -> f.length()
            else -> f.listFiles()?.sumOf { walk(it) } ?: 0L
        }
        return walk(File(context.filesDir, "stickers"))
    }

    companion object {
        fun tagsToJson(tags: List<String>): String = JSONArray(tags.take(3)).toString()

        fun parseTags(json: String): List<String> = runCatching {
            val arr = JSONArray(json)
            (0 until arr.length()).map { arr.getString(it) }
        }.getOrDefault(emptyList())
    }
}
