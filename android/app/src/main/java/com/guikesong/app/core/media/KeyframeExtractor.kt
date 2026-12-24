package com.guikesong.app.core.media

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import kotlin.math.max
import kotlin.math.min

/**
 * 最佳关键帧选取（§3.2 三级兜底的前两级）：
 * 每秒抽 6 帧 → Laplacian 方差（清晰度）+ 帧间差分（稳定性）综合评分
 * → 曝光直方图修正（过曝/欠曝顺延次优帧）。用户兜底「换一帧」在 UI 层。
 */
object KeyframeExtractor {

    fun extractBest(videoPath: String): Bitmap? {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(videoPath)
            val durationMs = retriever
                .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 3000L
            val durationUs = durationMs * 1000
            val stepUs = 1_000_000L / 6 // 每秒 6 帧

            val scored = mutableListOf<Pair<Bitmap, Double>>()
            var prevSmall: IntArray? = null
            var t = stepUs / 2
            while (t < durationUs) {
                val frame = retriever.getFrameAtTime(t, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                if (frame != null) {
                    val small = downscaleGray(frame, 96)
                    val sharp = laplacianVariance(small, 96)
                    val stable = prevSmall?.let { frameStability(small, it) } ?: 0.5
                    val exposureOk = !isBadExposure(small)
                    val score = sharp * 0.7 + stable * 0.3 + if (exposureOk) 0.2 else -1.0
                    scored.add(frame to score)
                    prevSmall = small
                }
                t += stepUs
            }

            val best = scored.maxByOrNull { it.second }?.first
            scored.forEach { if (it.first != best) it.first.recycle() }
            best
        } catch (_: Exception) {
            null
        } finally {
            runCatching { retriever.release() }
        }
    }

    /**
     * 确认条缩略图（§3.1）：只取中段一帧并降采样，不参与评分。
     * 用于拍后确认条的缩略图与画风实时预览底图。
     */
    fun previewFrame(videoPath: String, maxSize: Int = 320): Bitmap? {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(videoPath)
            val durationMs = retriever
                .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 3000L
            val frame = retriever.getFrameAtTime(
                (durationMs / 2) * 1000,
                MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
            ) ?: return null
            val longest = max(frame.width, frame.height)
            if (longest <= maxSize) return frame
            val scale = maxSize.toFloat() / longest
            val small = Bitmap.createScaledBitmap(
                frame,
                (frame.width * scale).toInt().coerceAtLeast(1),
                (frame.height * scale).toInt().coerceAtLeast(1),
                true,
            )
            if (small !== frame) frame.recycle()
            return small
        } catch (_: Exception) {
            return null
        } finally {
            runCatching { retriever.release() }
        }
    }

    /** 抽全部候选帧（供「换一帧」逐帧预览） */
    fun extractCandidates(videoPath: String, maxCount: Int = 18): List<Bitmap> {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(videoPath)
            val durationMs = retriever
                .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 3000L
            val step = max(1L, durationMs / maxCount)
            val frames = mutableListOf<Bitmap>()
            var t = 0L
            while (t < durationMs && frames.size < maxCount) {
                retriever.getFrameAtTime(t * 1000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)?.let(frames::add)
                t += step
            }
            frames
        } catch (_: Exception) {
            emptyList()
        } finally {
            runCatching { retriever.release() }
        }
    }

    private fun downscaleGray(src: Bitmap, size: Int): IntArray {
        val w = min(size, src.width)
        val h = min(size, src.height)
        val small = Bitmap.createScaledBitmap(src, w, h, true)
        val pixels = IntArray(w * h)
        small.getPixels(pixels, 0, w, 0, 0, w, h)
        if (small != src) small.recycle()
        // 转灰度
        for (i in pixels.indices) {
            val p = pixels[i]
            val r = (p shr 16) and 0xFF
            val g = (p shr 8) and 0xFF
            val b = p and 0xFF
            pixels[i] = (r * 299 + g * 587 + b * 114) / 1000
        }
        return pixels
    }

    /** Laplacian 方差：越大越清晰 */
    private fun laplacianVariance(gray: IntArray, size: Int): Double {
        val w = size
        val h = gray.size / size
        if (w < 3 || h < 3) return 0.0
        var sum = 0.0
        var sumSq = 0.0
        var n = 0
        for (y in 1 until h - 1) {
            for (x in 1 until w - 1) {
                val c = gray[y * w + x]
                val lap = 4 * c - gray[y * w + x - 1] - gray[y * w + x + 1] -
                    gray[(y - 1) * w + x] - gray[(y + 1) * w + x]
                sum += lap
                sumSq += lap.toDouble() * lap
                n++
            }
        }
        if (n == 0) return 0.0
        val mean = sum / n
        return (sumSq / n - mean * mean) / 1000.0
    }

    /** 帧间差分稳定性：与上一帧差异越小越稳，归一化到 0..1 */
    private fun frameStability(cur: IntArray, prev: IntArray): Double {
        val n = min(cur.size, prev.size)
        if (n == 0) return 0.5
        var diff = 0L
        val stride = max(1, n / 2048)
        var cnt = 0
        var i = 0
        while (i < n) {
            diff += kotlin.math.abs(cur[i] - prev[i])
            cnt++
            i += stride
        }
        val mean = diff.toDouble() / max(1, cnt) / 255.0
        return 1.0 - mean.coerceIn(0.0, 1.0)
    }

    /** 直方图两端截断 >30% 判定过曝/欠曝 */
    private fun isBadExposure(gray: IntArray): Boolean {
        if (gray.isEmpty()) return false
        var clipped = 0
        for (v in gray) {
            if (v < 8 || v > 247) clipped++
        }
        return clipped.toDouble() / gray.size > 0.3
    }
}
