package com.guikesong.app.core.media

import android.graphics.Bitmap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.Closeable
import kotlin.coroutines.resume

/**
 * 端侧主体抠图（§3.2 轮廓贴纸样式）。
 * 失败返回 null，调用方静默回落矩形白边兜底样式。
 */
class SubjectCutout : Closeable {

    private val segmenter = SubjectSegmentation.getClient(
        SubjectSegmenterOptions.Builder()
            .enableForegroundBitmap()
            .build()
    )

    suspend fun cutout(bitmap: Bitmap): Bitmap? = suspendCancellableCoroutine { cont ->
        runCatching {
            segmenter.process(InputImage.fromBitmap(bitmap, 0))
                .addOnSuccessListener { result -> cont.resume(result.foregroundBitmap) }
                .addOnFailureListener { cont.resume(null) }
        }.onFailure { cont.resume(null) }
    }

    override fun close() {
        runCatching { segmenter.close() }
    }
}
