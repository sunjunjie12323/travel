package com.guikesong.app.core.media

import android.content.Context
import android.graphics.Bitmap
import org.tensorflow.lite.Interpreter
import java.io.Closeable
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * 画风迁移（§3.2）：TF Hub magenta arbitrary-image-stylization-v1-256（fp16 lite 模型，已内置 assets）。
 * 预测网络抽风格瓶颈向量 → 转换网络渲染 384px 风格化图。
 * 任何一步失败返回 null，调用方静默回落原图（先有记忆，再有画）。
 *
 * ⚠️ 风格图占位中：当前风格纹理由 ArtStyleAssets 程序生成，
 * 正式版必须替换为取得传承人/机构书面授权的非遗纹样样本（§10 风险表）。
 */
class StyleTransferer(context: Context) : Closeable {

    private val predictor: Interpreter
    private val transformer: Interpreter

    init {
        predictor = createInterpreter(loadAsset(context, "style_prediction.tflite"))
        transformer = createInterpreter(loadAsset(context, "style_transfer.tflite"))
    }

    fun stylize(content: Bitmap, style: Bitmap): Bitmap? = runCatching {
        // 1. 风格瓶颈向量 [1,1,1,100]
        val bottleneck = Array(1) { Array(1) { Array(1) { FloatArray(BOTTLENECK_SIZE) } } }
        predictor.run(bitmapToBuffer(style, STYLE_SIZE), bottleneck)

        // 2. 内容图 384x384 + 瓶颈 → 风格化 [1,384,384,3]
        val output = Array(1) { Array(CONTENT_SIZE) { Array(CONTENT_SIZE) { FloatArray(3) } } }
        transformer.runForMultipleInputsOutputs(
            arrayOf(bitmapToBuffer(content, CONTENT_SIZE), bottleneck),
            mapOf(0 to output),
        )
        arrayToBitmap(output, CONTENT_SIZE)
    }.getOrNull()

    private fun createInterpreter(model: ByteBuffer): Interpreter {
        // 优先 GPU 代理，失败回落 CPU 4 线程
        runCatching {
            val delegate = org.tensorflow.lite.gpu.GpuDelegate()
            return Interpreter(model, Interpreter.Options().addDelegate(delegate))
        }
        return Interpreter(model, Interpreter.Options().apply { numThreads = 4 })
    }

    private fun loadAsset(context: Context, name: String): ByteBuffer =
        context.assets.open(name).use { ins ->
            val bytes = ins.readBytes()
            ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder()).apply {
                put(bytes)
                rewind()
            }
        }

    private fun bitmapToBuffer(src: Bitmap, size: Int): ByteBuffer {
        val scaled = Bitmap.createScaledBitmap(src, size, size, true)
        val buffer = ByteBuffer.allocateDirect(size * size * 3 * 4).order(ByteOrder.nativeOrder())
        val pixels = IntArray(size * size)
        scaled.getPixels(pixels, 0, size, 0, 0, size, size)
        for (p in pixels) {
            buffer.putFloat(((p shr 16) and 0xFF) / 255f)
            buffer.putFloat(((p shr 8) and 0xFF) / 255f)
            buffer.putFloat((p and 0xFF) / 255f)
        }
        buffer.rewind()
        if (scaled != src) scaled.recycle()
        return buffer
    }

    private fun arrayToBitmap(data: Array<Array<Array<FloatArray>>>, size: Int): Bitmap {
        val pixels = IntArray(size * size)
        for (y in 0 until size) {
            for (x in 0 until size) {
                val r = (data[0][y][x][0].coerceIn(0f, 1f) * 255).toInt()
                val g = (data[0][y][x][1].coerceIn(0f, 1f) * 255).toInt()
                val b = (data[0][y][x][2].coerceIn(0f, 1f) * 255).toInt()
                pixels[y * size + x] = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
            }
        }
        return Bitmap.createBitmap(pixels, size, size, Bitmap.Config.ARGB_8888)
    }

    override fun close() {
        runCatching { predictor.close() }
        runCatching { transformer.close() }
    }

    companion object {
        private const val STYLE_SIZE = 256
        private const val CONTENT_SIZE = 384
        private const val BOTTLENECK_SIZE = 100
    }
}
