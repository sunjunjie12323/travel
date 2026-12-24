package com.guikesong.app.core.media

import androidx.compose.ui.graphics.ColorMatrix

/**
 * 画风实时预览（§3.1 确认条「画风：一排风格缩略图实时预览」）。
 *
 * 真正的风格迁移在 [StyleTransferer] 里跑，重且只在落库时做一次；
 * 这里给的是与 Web 端 CSS 滤镜同性质的**近似预览**：只做饱和度 + 对比度矩阵，
 * 保证点一下立刻看到色调变化，不阻塞连续拍摄。
 */
object StylePreview {

    /** styleId → 近似 ColorMatrix；null = 原图（不做任何处理） */
    fun matrixOf(styleId: Int): ColorMatrix? = when (styleId) {
        1 -> matrix(saturation = 1.18f, contrast = 1.08f)  // 油画：稍艳、稍厚
        2 -> matrix(saturation = 1.80f, contrast = 1.25f)  // 卡通：平滑色块 + 高饱和
        3 -> matrix(saturation = 1.90f, contrast = 1.45f)  // 贴纸风：粗描边 + 高饱和
        4 -> matrix(saturation = 0.72f, contrast = 1.12f)  // 蜡染：靛蓝低饱和
        5 -> matrix(saturation = 1.55f, contrast = 1.10f)  // 苗绣：丝线高饱和
        6 -> matrix(saturation = 0.55f, contrast = 1.05f)  // 抽象编辑：克制低饱和
        else -> null
    }

    /**
     * 饱和度 + 对比度合成矩阵（4×5 行主序，与 Android/Compose ColorMatrix 布局一致）：
     * 先做对比度 `C(v) = c·v + (0.5 − 0.5c)`，再做饱和度 `S`（Rec.601 亮度权重）。
     * 因饱和度矩阵每行系数和为 1，偏移量直接等于 (0.5 − 0.5c)。
     */
    private fun matrix(saturation: Float, contrast: Float): ColorMatrix {
        val lr = 0.299f
        val lg = 0.587f
        val lb = 0.114f
        val s = saturation
        val c = contrast
        val bias = 0.5f - 0.5f * c
        fun row(a: Float, b: Float, d: Float) = floatArrayOf(a * c, b * c, d * c, 0f, bias)

        val redLevel = lr * (1f - s)
        val greenLevel = lg * (1f - s)
        val blueLevel = lb * (1f - s)
        val values = row(redLevel + s, greenLevel, blueLevel) +
            row(redLevel, greenLevel + s, blueLevel) +
            row(redLevel, greenLevel, blueLevel + s) +
            floatArrayOf(0f, 0f, 0f, 1f, 0f)
        return ColorMatrix(values)
    }
}