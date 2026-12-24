package com.guikesong.app.feature.home

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import androidx.core.graphics.withSave
import com.guikesong.app.core.geo.ChinaProvinces
import com.guikesong.app.data.local.Sticker
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.min

/** 目录页一行（§3.3：省名 · N 次到访 · M 张） */
data class TocEntry(
    val provinceId: String,
    val name: String,
    val visits: Int,
    val count: Int,
)

/** 书页内容 → 位图（供 3D 弯曲网格使用） */
object PageBitmapRenderer {

    private val SageEdge = Color.rgb(0x7F, 0xA9, 0x8E)
    private val PageCream = Color.rgb(0xF6, 0xF0, 0xDD)
    private val Ink = Color.rgb(0x4A, 0x46, 0x40)
    private val Caption = Color.rgb(0x9C, 0x96, 0x8B)
    private val RuleInk = Color.argb(60, 0x4A, 0x46, 0x40)

    /** §4.1 收藏标记：34% 透明度 · #E2573B */
    private val FavoriteHeart = Color.rgb(0xE2, 0x57, 0x3B)

    /** 目录页排版：绘制与点击命中**共用同一组常量**，否则行位置会两处漂移 */
    private const val TOC_FIRST_ROW_Y = 0.235f
    private const val TOC_ROW_GAP = 0.068f
    private const val TOC_MAX_ROWS = 10

    private val bitmapCache = HashMap<String, Bitmap>()

    private fun loadScaled(file: File, maxSize: Int): Bitmap? {
        if (!file.exists()) return null
        bitmapCache[file.absolutePath]?.let { return it }
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, opts)
        val sample = maxOf(1, min(opts.outWidth, opts.outHeight) / maxSize)
        val bmp = BitmapFactory.decodeFile(
            file.absolutePath,
            BitmapFactory.Options().apply { inSampleSize = sample },
        ) ?: return null
        if (bitmapCache.size > 24) bitmapCache.clear()
        bitmapCache[file.absolutePath] = bmp
        return bmp
    }

    fun render(
        context: Context,
        filesDir: File,
        width: Int,
        height: Int,
        stickers: List<Sticker>,
        decors: List<Decor>,
        emptyHint: String?,
        /** §3.2「设置可锁定 0°」：为 true 时贴纸倾角一律 0，覆盖库里的 rotation */
        lockRotation: Boolean = false,
    ): Bitmap {
        val out = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)

        // 灰绿书脊框 + 米色纸
        c.drawColor(SageEdge)
        c.drawRoundRect(
            RectF(8f, 8f, width - 8f, height - 8f),
            22f, 22f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { color = PageCream },
        )

        if (stickers.isEmpty() && decors.isEmpty() && emptyHint != null) {
            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Caption
                textSize = 30f
                textAlign = Paint.Align.CENTER
            }
            emptyHint.split("\n").forEachIndexed { i, line ->
                c.drawText(line, width / 2f, height / 2f - 20f + i * 42f, p)
            }
        }

        // 手绘笔迹
        decors.filter { it.kind == 0 }.forEach { d ->
            if (d.points.size > 1) {
                val path = Path()
                d.points.forEachIndexed { i, pt ->
                    val px = pt.x * width
                    val py = pt.y * height
                    if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
                }
                c.drawPath(
                    path,
                    Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        color = Ink
                        style = Paint.Style.STROKE
                        strokeWidth = 6f
                        alpha = 190
                    },
                )
            }
        }

        // 表情 / 文字
        decors.forEach { d ->
            when (d.kind) {
                1 -> c.drawText(
                    d.content, d.x * width, d.y * height,
                    Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 52f },
                )
                2 -> c.drawText(
                    d.content, d.x * width, d.y * height,
                    Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        textSize = 32f
                        color = Ink
                        typeface = Typeface.SERIF
                    },
                )
            }
        }

        // 贴纸（旋转 + 白边投影）
        stickers.forEach { s ->
            val bmp = loadScaled(File(filesDir, s.cutoutPath ?: s.thumbPath), 420) ?: return@forEach
            val targetW = width * 0.30f * s.scale
            val scale = targetW / bmp.width
            val cx = s.posX * width
            val cy = s.posY * height
            c.withSave {
                translate(cx, cy)
                rotate(if (lockRotation) 0f else s.rotation)
                // 白边底卡
                val cardPad = 10f
                val cw = bmp.width * scale + cardPad * 2
                val ch = bmp.height * scale + cardPad * 2
                val cardPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = Color.WHITE
                    setShadowLayer(8f, 0f, 3f, 0x33000000)
                }
                drawRoundRect(RectF(-cw / 2, -ch / 2, cw / 2, ch / 2), 6f, 6f, cardPaint)
                val m = Matrix().apply {
                    postScale(scale, scale)
                    postTranslate(-bmp.width * scale / 2, -bmp.height * scale / 2)
                }
                drawBitmap(bmp, m, Paint(Paint.FILTER_BITMAP_FLAG))
                // 收藏标记（§4.1）：贴纸右上角一角极淡半透明心形
                if (s.isFavorite) {
                    drawFavoriteMark(this, cw / 2 - 20f, -ch / 2 + 20f, 30f)
                }
                // 落款
                val date = SimpleDateFormat("yyyy.MM", Locale.CHINA).format(Date(s.takenAt))
                drawText(
                    "$date · ${ChinaProvinces.nameOf(s.provinceId)}",
                    0f, ch / 2 + 26f,
                    Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        color = Caption
                        textSize = 22f
                        textAlign = Paint.Align.CENTER
                        typeface = Typeface.create(Typeface.SERIF, Typeface.ITALIC)
                    },
                )
            }
        }
        return out
    }

    /**
     * 收藏心形（§4.1：极淡半透明，34% 透明度 · #E2573B）。
     * 双贝塞尔两瓣 + 下方尖角，画在贴纸白卡的右上角内。
     */
    private fun drawFavoriteMark(c: Canvas, cx: Float, cy: Float, size: Float) {
        val path = Path().apply {
            moveTo(cx, cy + size * 0.42f)
            cubicTo(
                cx - size * 0.60f, cy + size * 0.04f,
                cx - size * 0.55f, cy - size * 0.52f,
                cx, cy - size * 0.16f,
            )
            cubicTo(
                cx + size * 0.55f, cy - size * 0.52f,
                cx + size * 0.60f, cy + size * 0.04f,
                cx, cy + size * 0.42f,
            )
            close()
        }
        c.drawPath(
            path,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = FavoriteHeart
                alpha = (255 * 0.34f).toInt()
            },
        )
    }

    /**
     * 目录页（§3.3）：首屏就是它。每行「省名 · N 次到访 · M 张」，
     * 行位置由 [TOC_FIRST_ROW_Y]/[TOC_ROW_GAP] 决定，点击命中走 [tocRowIndexAt]。
     */
    fun renderToc(width: Int, height: Int, entries: List<TocEntry>): Bitmap {
        val out = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        c.drawColor(SageEdge)
        c.drawRoundRect(
            RectF(8f, 8f, width - 8f, height - 8f),
            22f, 22f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { color = PageCream },
        )

        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Ink
            textSize = 46f
            typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
        }
        val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Caption
            textSize = 24f
            typeface = Typeface.create(Typeface.SERIF, Typeface.NORMAL)
        }
        c.drawText("目录", 52f, height * 0.105f, titlePaint)
        c.drawText("省名 · 到访次数 · 贴纸数", 52f, height * 0.155f, subPaint)
        c.drawLine(
            52f, height * 0.175f, width - 52f, height * 0.175f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { color = RuleInk; strokeWidth = 1.6f },
        )

        if (entries.isEmpty()) {
            c.drawText(
                "本子还是空的", width / 2f, height / 2f,
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = Caption
                    textSize = 30f
                    textAlign = Paint.Align.CENTER
                },
            )
            return out
        }

        val namePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Ink
            textSize = 34f
            typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
        }
        val metaPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Caption
            textSize = 24f
            textAlign = Paint.Align.RIGHT
        }
        val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(70, 0x9C, 0x96, 0x8B)
            strokeWidth = 2f
        }
        val rowRule = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(26, 0x4A, 0x46, 0x40)
            strokeWidth = 1f
        }

        entries.take(TOC_MAX_ROWS).forEachIndexed { index, entry ->
            val y = height * (TOC_FIRST_ROW_Y + index * TOC_ROW_GAP)
            val meta = "${entry.visits} 次 · ${entry.count} 张"
            c.drawText(entry.name, 52f, y, namePaint)
            c.drawText(meta, width - 52f, y, metaPaint)
            // 引导点线
            val startX = 52f + namePaint.measureText(entry.name) + 18f
            val endX = width - 52f - metaPaint.measureText(meta) - 18f
            var x = startX
            while (x < endX) {
                c.drawPoint(x, y - 8f, dotPaint)
                x += 13f
            }
            c.drawLine(52f, y + height * 0.022f, width - 52f, y + height * 0.022f, rowRule)
        }

        if (entries.size > TOC_MAX_ROWS) {
            c.drawText(
                "… 还有 ${entries.size - TOC_MAX_ROWS} 个省",
                52f,
                height * (TOC_FIRST_ROW_Y + TOC_MAX_ROWS * TOC_ROW_GAP),
                Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Caption; textSize = 22f },
            )
        }
        return out
    }

    /** 目录页点击命中：ny 为页内归一化纵坐标，落在哪一行 */
    fun tocRowIndexAt(ny: Float, entryCount: Int): Int? {
        if (entryCount <= 0) return null
        val shown = min(entryCount, TOC_MAX_ROWS)
        for (i in 0 until shown) {
            val cy = TOC_FIRST_ROW_Y + i * TOC_ROW_GAP
            if (ny >= cy - TOC_ROW_GAP / 2f && ny <= cy + TOC_ROW_GAP / 2f) return i
        }
        return null
    }

    /**
     * 章节扉页（§3.3）：省名 + 到访时间段 + 贴纸数，
     * 底色 = 该章关键帧主色向纸色柔和混合 58%（避免整页过饱和，与 Web 端同口径）。
     */
    fun renderChapter(
        width: Int,
        height: Int,
        name: String,
        visits: Int,
        count: Int,
        dateRange: String,
        coverColor: Int?,
    ): Bitmap {
        val out = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        c.drawColor(SageEdge)
        c.drawRoundRect(
            RectF(8f, 8f, width - 8f, height - 8f),
            22f, 22f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { color = softCoverColor(coverColor) },
        )

        val rule = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = RuleInk; strokeWidth = 1.6f }
        c.drawLine(52f, height * 0.34f, width - 52f, height * 0.34f, rule)
        c.drawLine(52f, height * 0.62f, width - 52f, height * 0.62f, rule)

        c.drawText(
            name,
            width / 2f,
            height * 0.46f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Ink
                textSize = 58f
                textAlign = Paint.Align.CENTER
                typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
            },
        )
        c.drawText(
            "$visits 次到访 · $count 张",
            width / 2f,
            height * 0.535f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Caption
                textSize = 28f
                textAlign = Paint.Align.CENTER
                typeface = Typeface.SERIF
            },
        )
        c.drawText(
            dateRange,
            width / 2f,
            height * 0.575f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Caption
                textSize = 22f
                textAlign = Paint.Align.CENTER
                typeface = Typeface.create(Typeface.SERIF, Typeface.ITALIC)
            },
        )
        c.drawText(
            "轻点进入 · 左右翻页",
            width / 2f,
            height * 0.72f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Caption
                textSize = 20f
                textAlign = Paint.Align.CENTER
                typeface = Typeface.create(Typeface.SERIF, Typeface.ITALIC)
            },
        )
        return out
    }

    /** 向纸色混合 58%：章节扉页底色不过饱和 */
    private fun softCoverColor(coverColor: Int?): Int {
        val base = coverColor ?: Color.rgb(0xE8, 0xDF, 0xC9)
        val paper = Color.rgb(0xFD, 0xF8, 0xEE)
        val w = 0.58f
        fun channel(shift: Int): Int {
            val v = ((base shr shift) and 0xFF) * (1f - w) + ((paper shr shift) and 0xFF) * w
            return v.toInt().coerceIn(0, 255)
        }
        return Color.rgb(channel(16), channel(8), channel(0))
    }
}