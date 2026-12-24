package com.guikesong.app.core.share

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Typeface
import com.guikesong.app.core.geo.GuizhouRegions
import com.guikesong.app.data.local.Sticker
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** 「我的贵州手账」分享图（§二主赛道）：1080×1440 离屏渲染，九宫贴纸 + 点亮统计 + 手写字标题 */
object ShareImageGenerator {

    fun generate(context: Context, stickers: List<Sticker>, litRegionNames: List<String>): File {
        val w = 1080
        val h = 1440
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(0xFFFAF8F3.toInt())

        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xFF4A4640.toInt()
            textSize = 76f
            typeface = Typeface.SERIF
            isFakeBoldText = true
        }
        val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xFF9C968B.toInt()
            textSize = 38f
            typeface = Typeface.SERIF
        }
        canvas.drawText("我的贵州手账", 80f, 150f, titlePaint)
        canvas.drawText(
            SimpleDateFormat("yyyy.MM.dd", Locale.CHINA).format(Date()),
            80f, 210f, subPaint,
        )

        // 九宫贴纸
        val margin = 80
        val gap = 24
        val cell = (w - margin * 2 - gap * 2) / 3
        stickers.take(9).forEachIndexed { i, sticker ->
            val file = File(context.filesDir, sticker.cutoutPath ?: sticker.thumbPath)
            val src = BitmapFactory.decodeFile(file.absolutePath) ?: return@forEachIndexed
            val scaled = Bitmap.createScaledBitmap(src, cell, cell, true)
            val col = i % 3
            val row = i / 3
            val x = (margin + col * (cell + gap)).toFloat()
            val y = (260 + row * (cell + gap)).toFloat()
            val matrix = Matrix().apply {
                postRotate(sticker.rotation, cell / 2f, cell / 2f)
                postTranslate(x, y)
            }
            canvas.drawBitmap(scaled, matrix, null)
            if (scaled != src) scaled.recycle()
            src.recycle()
        }

        // 底部：点亮统计 + 落款
        canvas.drawText(
            "点亮 ${litRegionNames.size}/${GuizhouRegions.all.size} 市州：${litRegionNames.joinToString(" · ")}",
            80f, (h - 130).toFloat(), subPaint,
        )
        canvas.drawText("旅行绘本 · 封面是画，点开是人间", 80f, (h - 70).toFloat(), subPaint)

        val out = File(context.cacheDir, "share/guizhou_journal.png").apply { parentFile?.mkdirs() }
        FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bmp.recycle()
        return out
    }
}
