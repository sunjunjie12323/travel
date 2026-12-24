package com.guikesong.app.core.media

import android.content.Context
import android.graphics.Bitmap
import com.guikesong.app.data.local.Sticker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.min

/** 「换一帧」（§3.2 三级兜底之用户兜底）：用选定帧重走抠图+渲染，覆盖封面文件，DB 路径不变 */
object FrameChanger {

    suspend fun apply(context: Context, sticker: Sticker, frame: Bitmap): Boolean =
        withContext(Dispatchers.IO) {
            runCatching {
                val dir = File(context.filesDir, sticker.videoPath).parentFile ?: return@runCatching
                val id = sticker.id

                StickerRenderer.saveWebp(frame, File(dir, "${id}_key.webp"), quality = 90)

                // 换帧后沿用该贴纸的画风（原图照存，风格化只作用于封面）
                val styled = if (sticker.styleId > 0) {
                    StyleTransferer(context).use { transferer ->
                        ArtStyleAssets.styleBitmap(context, sticker.styleId)?.let { style ->
                            transferer.stylize(frame, style)
                        }
                    } ?: frame
                } else {
                    frame
                }

                val rendered = SubjectCutout().use { it.cutout(styled) }?.let { cutout ->
                    val outline = (min(cutout.width, cutout.height) * 0.05f).toInt().coerceAtLeast(6)
                    StickerRenderer.renderCutoutSticker(cutout, outline)
                } ?: StickerRenderer.renderFallbackRectSticker(styled)
                StickerRenderer.savePng(rendered, File(dir, "${id}_cutout.png"))

                StickerRenderer.saveWebp(
                    StickerRenderer.makeThumb(rendered, 300),
                    File(dir, "${id}_thumb.webp"),
                    quality = 85,
                )
            }.isSuccess
        }
}
