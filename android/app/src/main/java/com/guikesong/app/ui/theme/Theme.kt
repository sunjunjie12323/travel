package com.guikesong.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.guikesong.app.R

// 视觉规范 §12：纸质感、暖白底
// 设计系统 v3：与 web/design.css 同源（四色有限色板 + 6 级字阶 + 4 级圆角 + 8pt 间距）
val Paper = Color(0xFFFAF7F2)          // 画布底，全工程只有这一种"白"
val SurfaceAlt = Color(0xFFF3EFE7)     // 次级面
val Ink = Color(0xFF1F2421)            // 主文字
val Ink2 = Color(0xFF5A625C)           // 次文字（纸上 5.8:1）
val Ink3 = Color(0xFF8A9189)           // 仅图标/分隔
val LineTone = Color(0xFFE5DFD3)       // 发丝描边
val Brand = Color(0xFF2F6B52)          // 松绿
val BrandSoft = Color(0xFFE4EEE7)
val Coral = Color(0xFFC9502B)
val CoralDeep = Color(0xFFB8451F)      // 行动色深（白字 5.37:1）
val CoralSoft = Color(0xFFFBEAE3)

// 旧名兼容别名（全工程仍在引用，避免大范围改动）
val PaperWhite = Paper
val PaperCard = Paper
val CorkBrown = Color(0xFFD9C4A9)
val InkGray = Ink
val CaptionGray = Ink2
val UnlitGray = Color(0xFFD9D6CE)
val Amber1 = Color(0xFFF3D9A4)
val Amber2 = Color(0xFFE8B45F)
val Amber3 = CoralDeep
val AccentGreen = Brand

// 8pt 间距与 4 级圆角（与 web 的 --s-* / --r-* 对应）
object Spacing {
    val x1 = 4.dp; val x2 = 8.dp; val x3 = 12.dp; val x4 = 16.dp
    val x5 = 24.dp; val x6 = 32.dp; val x7 = 40.dp
    val row = 56.dp
}
object Radius {
    val sm = 8.dp; val md = 14.dp; val lg = 20.dp; val pill = 999.dp
}

// 情感文字一律手写风：霞鹜文楷 Lite（OFL 开源可商用，lxgw/LxgwWenKai-Lite）
val HandwritingFamily: FontFamily = FontFamily(
    Font(R.font.lxgw_wenkai_lite, FontWeight.Normal),
    Font(R.font.lxgw_wenkai_lite, FontWeight.Medium),
    Font(R.font.lxgw_wenkai_lite, FontWeight.Bold),
)

private val GuikeColors = lightColorScheme(
    primary = Amber3,
    onPrimary = Color.White,
    secondary = AccentGreen,
    // 覆盖 Material3 默认紫：选中态指示器用暖纸色
    secondaryContainer = Color(0xFFF0E4CE),
    onSecondaryContainer = InkGray,
    background = PaperWhite,
    onBackground = InkGray,
    surface = PaperCard,
    onSurface = InkGray,
    surfaceVariant = PaperWhite,
    onSurfaceVariant = CaptionGray,
)

// 6 级字阶：11 / 13 / 15 / 18 / 22 / 28（展示层用手写体，正文用系统字保证可读性）
private val GuikeTypography = Typography(
    headlineLarge = TextStyle(fontFamily = HandwritingFamily, fontWeight = FontWeight.Bold, fontSize = 28.sp, color = Ink),
    headlineMedium = TextStyle(fontFamily = HandwritingFamily, fontWeight = FontWeight.Bold, fontSize = 22.sp, color = Ink),
    titleLarge = TextStyle(fontFamily = HandwritingFamily, fontWeight = FontWeight.Medium, fontSize = 18.sp, color = Ink),
    titleMedium = TextStyle(fontFamily = HandwritingFamily, fontWeight = FontWeight.Medium, fontSize = 15.sp, color = Ink),
    bodyLarge = TextStyle(fontFamily = FontFamily.Default, fontSize = 15.sp, color = Ink, lineHeight = 23.sp),
    bodyMedium = TextStyle(fontFamily = FontFamily.Default, fontSize = 13.sp, color = Ink2, lineHeight = 20.sp),
    bodySmall = TextStyle(fontFamily = FontFamily.Default, fontSize = 13.sp, color = Ink2, lineHeight = 18.sp),
    labelLarge = TextStyle(fontFamily = FontFamily.Default, fontWeight = FontWeight.Medium, fontSize = 13.sp, color = Ink),
    labelSmall = TextStyle(fontFamily = HandwritingFamily, fontStyle = FontStyle.Italic, fontSize = 11.sp, color = Ink2),
)

@Composable
fun GuikeSongTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = GuikeColors,
        typography = GuikeTypography,
        content = content,
    )
}
