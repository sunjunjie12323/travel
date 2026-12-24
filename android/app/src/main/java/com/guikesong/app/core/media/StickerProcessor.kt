package com.guikesong.app.core.media

import android.content.Context
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.data.repo.StickerRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import kotlin.math.min

/**
 * 贴纸生成流水线（§3.1 → §3.3）：
 * 3 秒 Live 视频 → 最佳关键帧 → 主体抠图（失败回落矩形白边）
 * → 轮廓贴纸 PNG + 关键帧 WebP + 缩略图落盘 → Room 落库 → 省份章节归档。
 */
class StickerProcessor(
    private val context: Context,
    private val repo: StickerRepository,
) {
    data class Input(
        val tempVideo: File,
        val provinceId: String,
        val provinceName: String,
        val regionCode: String?,
        val city: String?,
        val placeDetail: String?,
        val latitude: Double?,
        val longitude: Double?,
        val styleId: Int,
        val personTags: List<String>,
        val message: String,
        val poiId: String?,
    )

    suspend fun process(input: Input): Sticker = withContext(Dispatchers.IO) {
        repo.ensureProvince(input.provinceId, input.provinceName)

        val id = UUID.randomUUID().toString()
        val dir = repo.stickersDir(input.provinceId)

        // 1. 视频归档（HEVC/H.264 + AAC，编码取决于设备支持）
        val videoFile = File(dir, "$id.mp4")
        input.tempVideo.copyTo(videoFile, overwrite = true)
        input.tempVideo.delete()

        // 2. 最佳关键帧（三级兜底前两级；失败则取首帧，再失败才有罪）
        val keyframe = KeyframeExtractor.extractBest(videoFile.absolutePath)
        val keyFile = File(dir, "${id}_key.webp")
        if (keyframe != null) {
            StickerRenderer.saveWebp(keyframe, keyFile, quality = 90)
        }

        // 3. 画风迁移（仅作用于静态封面；原图关键帧已在上一步永久保存）
        //    失败静默回落原图——先有记忆，再有画
        val styledFrame = if (input.styleId > 0 && keyframe != null) {
            StyleTransferer(context).use { transferer ->
                ArtStyleAssets.styleBitmap(context, input.styleId)?.let { style ->
                    transferer.stylize(keyframe, style)
                }
            } ?: keyframe
        } else {
            keyframe
        }

        // 4. 主体抠图 → 轮廓贴纸；失败静默回落矩形白边
        val cutoutFile = File(dir, "${id}_cutout.png")
        var stickerBitmap = styledFrame?.let { frame ->
            val cutout = SubjectCutout().use { it.cutout(frame) }
            if (cutout != null) {
                val outline = (min(cutout.width, cutout.height) * 0.05f).toInt().coerceAtLeast(6)
                val rendered = StickerRenderer.renderCutoutSticker(cutout, outline)
                if (rendered != cutout) cutout.recycle()
                rendered
            } else {
                StickerRenderer.renderFallbackRectSticker(frame)
            }
        }
        if (stickerBitmap != null) {
            StickerRenderer.savePng(stickerBitmap, cutoutFile)
        }

        // 5. 缩略图 ~300px
        val thumbFile = File(dir, "${id}_thumb.webp")
        (stickerBitmap ?: keyframe)?.let {
            val thumb = StickerRenderer.makeThumb(it, 300)
            StickerRenderer.saveWebp(thumb, thumbFile, quality = 85)
            if (thumb != it) thumb.recycle()
        }

        // 5. 排版槽位（章节内序号 → 页码 + 槽位）
        val count = com.guikesong.app.data.ServiceLocator.db.stickerDao().countByProvince(input.provinceId)
        val (pageNo, slot, _) = PageTemplates.locate(count)

        // 6. 落库
        val sticker = Sticker(
            id = id,
            videoPath = relative(videoFile),
            keyframePath = if (keyframe != null) relative(keyFile) else "",
            cutoutPath = if (stickerBitmap != null) relative(cutoutFile) else null,
            thumbPath = relative(thumbFile),
            provinceId = input.provinceId,
            visitId = null,
            city = input.city,
            placeDetail = input.placeDetail,
            latitude = input.latitude,
            longitude = input.longitude,
            takenAt = System.currentTimeMillis(),
            personTags = StickerRepository.tagsToJson(input.personTags),
            message = input.message.take(200),
            styleId = input.styleId,
            pageNo = pageNo,
            posX = slot.x,
            posY = slot.y,
            rotation = slot.rotation,
            scale = slot.scale,
            isFavorite = false,
            showcaseX = null,
            showcaseY = null,
            placed = false, // v3.0：新贴纸先落在桌面上，用户拖入账本后才 placed=true
            muted = false,
            privateOnly = false,
            poiId = input.poiId,
            regionCode = input.regionCode,
            deletedAt = null,
        )
        repo.insertSticker(sticker)

        // 7. 章节扉页底色：该帧主色柔和揉进 Province.coverColor（§3.3）
        keyframe?.let { frame ->
            if (!frame.isRecycled) {
                runCatching { repo.blendProvinceCoverColor(input.provinceId, StickerRenderer.averageColor(frame)) }
            }
        }

        // 回收位图
        if (styledFrame != null && styledFrame != keyframe && !styledFrame.isRecycled) styledFrame.recycle()
        if (keyframe != null && !keyframe.isRecycled) keyframe.recycle()
        if (stickerBitmap != null && !stickerBitmap.isRecycled) stickerBitmap.recycle()

        sticker
    }

    private fun relative(file: File): String =
        file.relativeTo(context.filesDir).path
}
