package com.guikesong.app.core.media

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import kotlin.random.Random

/**
 * 画风纹理（styleId → 风格参考图）。
 *
 * 加载顺序：① assets/styles/style_{id}.jpg（设计师/AI 技能生成的正式风格图，即插即用）
 *           ② 程序生成的占位纹理（仅用于跑通链路）。
 * ⚠️ 正式版：蜡染/苗绣须替换为传承人书面授权纹样（§10）；
 * 抽象编辑风（styleId=8）由 photoabstract-editorial 技能生成风格图后落入 assets/styles/。
 */
object ArtStyleAssets {

    fun styleBitmap(context: Context, styleId: Int): Bitmap? {
        loadFromAssets(context, styleId)?.let { return it }
        return when (styleId) {
            1 -> oilPainting()
            2 -> cartoon()
            3 -> stickerStyle()
            4 -> batik()
            5 -> miaoEmbroidery()
            6 -> editorialAbstract()
            else -> null
        }
    }

    private fun loadFromAssets(context: Context, styleId: Int): Bitmap? {
        for (ext in listOf("png", "jpg")) {
            runCatching {
                context.assets.open("styles/style_$styleId.$ext").use { BitmapFactory.decodeStream(it) }
            }.getOrNull()?.let { return it }
        }
        return null
    }

    private fun newCanvas(): Pair<Bitmap, Canvas> {
        val bmp = Bitmap.createBitmap(256, 256, Bitmap.Config.ARGB_8888)
        return bmp to Canvas(bmp)
    }

    /** 油画：厚涂橙蓝笔触 */
    private fun oilPainting(): Bitmap {
        val (bmp, c) = newCanvas()
        c.drawColor(Color.rgb(216, 148, 60))
        val rnd = Random(7)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
        val colors = intArrayOf(
            Color.rgb(240, 190, 90), Color.rgb(180, 90, 40),
            Color.rgb(70, 110, 160), Color.rgb(235, 220, 170),
        )
        repeat(60) {
            paint.color = colors[rnd.nextInt(colors.size)]
            paint.strokeWidth = 10f + rnd.nextFloat() * 18f
            val x = rnd.nextFloat() * 256
            val y = rnd.nextFloat() * 256
            c.drawLine(x, y, x + rnd.nextFloat() * 60 - 30, y + rnd.nextFloat() * 24 - 12, paint)
        }
        return bmp
    }

    /** 卡通：明亮平滑色块 */
    private fun cartoon(): Bitmap {
        val (bmp, c) = newCanvas()
        c.drawColor(Color.rgb(120, 200, 235))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.color = Color.rgb(255, 235, 130); c.drawCircle(70f, 70f, 46f, paint)
        paint.color = Color.rgb(250, 140, 130); c.drawCircle(190f, 110f, 56f, paint)
        paint.color = Color.rgb(120, 210, 140); c.drawCircle(120f, 200f, 64f, paint)
        paint.color = Color.rgb(250, 250, 250); c.drawCircle(210f, 210f, 30f, paint)
        return bmp
    }

    /** 贴纸风：高饱和底 + 粗黑描边网格 */
    private fun stickerStyle(): Bitmap {
        val (bmp, c) = newCanvas()
        c.drawColor(Color.rgb(255, 90, 90))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.color = Color.rgb(255, 210, 60); c.drawCircle(80f, 90f, 60f, paint)
        paint.color = Color.rgb(70, 130, 255); c.drawCircle(185f, 170f, 66f, paint)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 12f
        paint.color = Color.BLACK
        c.drawCircle(80f, 90f, 60f, paint)
        c.drawCircle(185f, 170f, 66f, paint)
        c.drawLine(0f, 128f, 256f, 128f, paint)
        return bmp
    }

    /** 蜡染（占位）：靛蓝底 + 白色冰裂纹与点纹 */
    private fun batik(): Bitmap {
        val (bmp, c) = newCanvas()
        c.drawColor(Color.rgb(28, 58, 112))
        val rnd = Random(42)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.rgb(235, 240, 246)
            style = Paint.Style.STROKE
            strokeWidth = 3f
        }
        // 冰裂纹：折线
        repeat(14) {
            val path = Path()
            var x = rnd.nextFloat() * 256
            var y = rnd.nextFloat() * 256
            path.moveTo(x, y)
            repeat(5) {
                x += rnd.nextFloat() * 70 - 35
                y += rnd.nextFloat() * 70 - 35
                path.lineTo(x, y)
            }
            c.drawPath(path, paint)
        }
        // 点纹
        paint.style = Paint.Style.FILL
        repeat(40) {
            c.drawCircle(rnd.nextFloat() * 256, rnd.nextFloat() * 256, 2.5f + rnd.nextFloat() * 3f, paint)
        }
        return bmp
    }

    /**
     * 抽象编辑风（styleId=6，photo-abstract-editorial）。
     * 端侧兜底纹理：象牙底 + 照片衍生感的克制几何块 + 编辑细线。
     * 注：该风格的最佳形态是 AI 生成（照片主体 + 下方抽象记忆面板 + 衬线标题），
     * 端侧 TFLite 仅作离线兜底；技能本体已装于本机技能目录，用于生成正式风格图。
     */
    private fun editorialAbstract(): Bitmap {
        val (bmp, c) = newCanvas()
        // 象牙底
        c.drawColor(Color.rgb(240, 236, 228))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val rnd = Random(11)
        // 克制的几何块（低饱和，源自照片取色的暖灰/墨青/赭石）
        paint.color = Color.rgb(52, 74, 82)
        c.drawRect(36f, 30f, 128f, 118f, paint)
        paint.color = Color.rgb(178, 120, 78)
        c.drawRect(140f, 96f, 224f, 168f, paint)
        paint.color = Color.rgb(196, 188, 172)
        c.drawRect(56f, 150f, 150f, 224f, paint)
        // 编辑细线
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 1.5f
        paint.color = Color.rgb(90, 86, 78)
        c.drawLine(24f, 136f, 232f, 136f, paint)
        c.drawLine(160f, 24f, 160f, 232f, paint)
        // 细小标记点（记忆锚点）
        paint.style = Paint.Style.FILL
        repeat(6) {
            c.drawCircle(30f + rnd.nextFloat() * 196f, 30f + rnd.nextFloat() * 196f, 2.5f, paint)
        }
        return bmp
    }

    /** 苗绣（占位）：深色底 + 高饱和对称菱形纹 */
    private fun miaoEmbroidery(): Bitmap {
        val (bmp, c) = newCanvas()
        c.drawColor(Color.rgb(38, 30, 34))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val colors = intArrayOf(
            Color.rgb(228, 60, 80), Color.rgb(245, 180, 50),
            Color.rgb(70, 190, 130), Color.rgb(235, 235, 225),
        )
        var idx = 0
        for (row in 0 until 4) {
            for (col in 0 until 4) {
                val cx = 32f + col * 64f
                val cy = 32f + row * 64f
                paint.color = colors[idx++ % colors.size]
                val path = Path().apply {
                    moveTo(cx, cy - 22f); lineTo(cx + 22f, cy)
                    lineTo(cx, cy + 22f); lineTo(cx - 22f, cy); close()
                }
                c.drawPath(path, paint)
                paint.color = colors[idx % colors.size]
                c.drawCircle(cx, cy, 7f, paint)
            }
        }
        return bmp
    }
}
