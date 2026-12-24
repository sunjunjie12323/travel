package com.guikesong.app.core.media

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import java.io.File
import java.io.FileOutputStream
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * 贴纸渲染（§3.2）：
 * - 轮廓贴纸：抠图主体 + 轮廓外扩白色描边（剪影偏移叠加法），透明背景；
 * - 兜底样式：矩形白边（拍立得式），抠图失败时静默回落；
 * - 导出 WebP（质量 90）/ PNG（透明通道）+ ~300px 缩略图。
 */
object StickerRenderer {

    /** 轮廓贴纸：主体外扩一圈白描边，输出含透明通道的 PNG 位图 */
    fun renderCutoutSticker(cutout: Bitmap, outlinePx: Int): Bitmap {
        val o = outlinePx.coerceAtLeast(2)
        val out = Bitmap.createBitmap(cutout.width + o * 2, cutout.height + o * 2, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        // 白剪影：多方向偏移叠加形成描边
        val silhouette = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            colorFilter = PorterDuffColorFilter(Color.WHITE, PorterDuff.Mode.SRC_IN)
        }
        val steps = 16
        for (i in 0 until steps) {
            val angle = Math.toRadians(i * 360.0 / steps)
            val dx = (cos(angle) * o).toFloat()
            val dy = (sin(angle) * o).toFloat()
            canvas.drawBitmap(cutout, o + dx, o + dy, silhouette)
        }
        canvas.drawBitmap(cutout, o.toFloat(), o.toFloat(), Paint(Paint.ANTI_ALIAS_FLAG))
        return out
    }

    /** 兜底：矩形白边贴纸（抠图失败时） */
    fun renderFallbackRectSticker(frame: Bitmap, borderRatio: Float = 0.06f): Bitmap {
        val border = (min(frame.width, frame.height) * borderRatio).roundToInt().coerceAtLeast(8)
        val out = Bitmap.createBitmap(frame.width + border * 2, frame.height + border * 2, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        canvas.drawColor(Color.WHITE)
        canvas.drawBitmap(frame, border.toFloat(), border.toFloat(), Paint(Paint.ANTI_ALIAS_FLAG))
        return out
    }

    fun makeThumb(src: Bitmap, maxSize: Int = 300): Bitmap {
        val scale = min(maxSize.toFloat() / src.width, maxSize.toFloat() / src.height)
        if (scale >= 1f) return src.copy(src.config ?: Bitmap.Config.ARGB_8888, false)
        return Bitmap.createScaledBitmap(
            src,
            (src.width * scale).roundToInt().coerceAtLeast(1),
            (src.height * scale).roundToInt().coerceAtLeast(1),
            true,
        )
    }

    /**
     * 主色采样（章节扉页底色用，§3.3「背景 = 该章节关键帧主色柔和均值」）：
     * 缩到 16×16 后逐像素求均值，比 Palette 轻，可在落库的 IO 线程里直接跑。
     */
    fun averageColor(bitmap: Bitmap): Int {
        val small = Bitmap.createScaledBitmap(bitmap, 16, 16, true)
        val pixels = IntArray(16 * 16)
        small.getPixels(pixels, 0, 16, 0, 0, 16, 16)
        if (small !== bitmap) small.recycle()
        var r = 0L
        var g = 0L
        var b = 0L
        var n = 0
        for (p in pixels) {
            val a = (p ushr 24) and 0xFF
            if (a < 16) continue      // 抠图透明区不参与
            r += (p shr 16) and 0xFF
            g += (p shr 8) and 0xFF
            b += p and 0xFF
            n++
        }
        if (n == 0) return Color.rgb(0xE8, 0xDF, 0xC9)
        return Color.rgb((r / n).toInt(), (g / n).toInt(), (b / n).toInt())
    }

    fun savePng(bitmap: Bitmap, file: File, quality: Int = 100) {
        FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, quality, it) }
    }

    fun saveWebp(bitmap: Bitmap, file: File, quality: Int = 90) {
        FileOutputStream(file).use {
            @Suppress("DEPRECATION")
            bitmap.compress(Bitmap.CompressFormat.WEBP, quality, it)
        }
    }
}
