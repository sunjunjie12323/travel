package com.guikesong.app.feature.camera

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.guikesong.app.ui.theme.AccentGreen
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.InkGray
import com.guikesong.app.ui.theme.PaperWhite

private val CtaOrange = Color(0xFFE8724A)
private val RingBlue = Color(0xFF7FB3E8)

/** 生成步骤（设计稿：识别主体 → 匹配画风 → 生成白边贴纸） */
private val steps = listOf("识别主体", "匹配画风", "生成白边贴纸")

@Composable
fun GeneratingScreen(
    onContinueShooting: () -> Unit,
    onGoHome: () -> Unit,
) {
    val state by GenerationBus.state.collectAsStateWithLifecycle()
    val progress = when (val s = state) {
        is GenerationBus.State.Working -> s.progress
        is GenerationBus.State.Done -> 1f
        else -> 0f
    }
    val animProgress by animateFloatAsState(
        targetValue = progress,
        animationSpec = tween(600, easing = FastOutSlowInEasing),
        label = "ring",
    )
    val currentStep = (animProgress * steps.size).toInt().coerceIn(0, steps.size - 1)

    // IP 摇摆
    val sway = rememberInfiniteTransition(label = "sway").animateFloat(
        initialValue = -5f, targetValue = 5f,
        animationSpec = infiniteRepeatable(tween(800, easing = LinearEasing), RepeatMode.Reverse),
        label = "swayAnim",
    )

    Column(
        Modifier
            .fillMaxSize()
            .background(PaperWhite)
            .statusBarsPadding()
            .padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(Modifier.fillMaxWidth()) {
            Spacer(Modifier.weight(1f))
            Surface(shape = RoundedCornerShape(14.dp), color = Color(0x11000000)) {
                Text(
                    "后台处理",
                    style = MaterialTheme.typography.bodyMedium,
                    color = CaptionGray,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                )
            }
        }
        Spacer(Modifier.height(24.dp))

        // 圆环进度（设计稿）
        Box(contentAlignment = Alignment.Center, modifier = Modifier.size(190.dp)) {
            Canvas(Modifier.fillMaxSize()) {
                val stroke = 14.dp.toPx()
                val inset = stroke / 2
                drawArc(
                    color = RingBlue.copy(alpha = 0.25f),
                    startAngle = -90f, sweepAngle = 360f, useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = androidx.compose.ui.geometry.Size(size.width - stroke, size.height - stroke),
                    style = Stroke(width = stroke, cap = StrokeCap.Round),
                )
                drawArc(
                    color = CtaOrange,
                    startAngle = -90f, sweepAngle = animProgress * 360f, useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = androidx.compose.ui.geometry.Size(size.width - stroke, size.height - stroke),
                    style = Stroke(width = stroke, cap = StrokeCap.Round),
                )
            }
            Text(
                "${(animProgress * 100).toInt()}%",
                style = MaterialTheme.typography.headlineLarge.copy(fontSize = 44.sp),
                color = InkGray,
            )
        }
        Spacer(Modifier.height(24.dp))

        // IP + 气泡
        Row(verticalAlignment = Alignment.CenterVertically) {
            AsyncImage(
                model = "file:///android_asset/draft/mascot_cam.png",
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier.size(90.dp).rotate(sway.value),
            )
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = PaperWhite,
                shadowElevation = 2.dp,
            ) {
                Text(
                    when (state) {
                        is GenerationBus.State.Done -> "贴好了！"
                        is GenerationBus.State.Failed -> "这张没贴成…"
                        else -> "图片生成中…"
                    },
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                )
            }
        }
        Spacer(Modifier.height(22.dp))

        // 步骤条
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = PaperWhite,
            shadowElevation = 1.dp,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                Modifier.fillMaxWidth().padding(16.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
            ) {
                steps.forEachIndexed { i, name ->
                    val done = animProgress >= (i + 1).toFloat() / steps.size
                    val active = !done && i == currentStep
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(
                            Modifier
                                .size(30.dp)
                                .background(
                                    when {
                                        done -> AccentGreen
                                        active -> CtaOrange
                                        else -> Color(0x15000000)
                                    },
                                    CircleShape,
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                if (done) "✓" else "${i + 1}",
                                color = if (done || active) Color.White else CaptionGray,
                                style = MaterialTheme.typography.titleMedium,
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            name,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (done || active) InkGray else CaptionGray,
                        )
                        Text(
                            if (done) "已完成" else if (active) "处理中" else "等待中",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (done) AccentGreen else if (active) CtaOrange else CaptionGray,
                        )
                    }
                }
            }
        }

        Spacer(Modifier.weight(1f))

        Button(
            onClick = onContinueShooting,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            colors = ButtonDefaults.buttonColors(containerColor = CtaOrange),
            shape = RoundedCornerShape(26.dp),
        ) { Text("继续拍", style = MaterialTheme.typography.titleLarge, color = Color.White) }
        Spacer(Modifier.height(10.dp))
        OutlinedButton(
            onClick = {
                GenerationBus.reset()
                onGoHome()
            },
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(26.dp),
            enabled = state is GenerationBus.State.Done || state is GenerationBus.State.Failed,
        ) { Text("稍后查看", style = MaterialTheme.typography.titleLarge) }
        Spacer(Modifier.height(8.dp))
        Text(
            "你可以继续拍摄，我们会在后台完成处理",
            style = MaterialTheme.typography.bodySmall,
            color = CaptionGray,
        )
    }
}
