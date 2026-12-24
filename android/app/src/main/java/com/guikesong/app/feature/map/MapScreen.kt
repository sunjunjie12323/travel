package com.guikesong.app.feature.map

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asComposePath
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.guikesong.app.core.geo.ChinaMapData
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.ProvinceCount
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.Amber1
import com.guikesong.app.ui.theme.Amber2
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.UnlitGray
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlin.math.min

class MapViewModel : ViewModel() {
    val counts: StateFlow<List<ProvinceCount>> = ServiceLocator.stickerRepo.observeCountsByProvince()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
}

private val BorderGray = Color(0xFFB8B2A6)

/**
 * 点亮图（§3.4）：内置矢量分省图，未点亮浅灰，点亮暖琥珀 3 档，
 * 点亮瞬间 ≤600ms 柔和填色（全图唯一动效），点击已点亮省跳章节。
 * 无缩放拖拽——它是"走过的版图"，不是导航工具。
 */
@Composable
fun MapScreen(onOpenChapter: (String) -> Unit, onOpenGuizhou: () -> Unit) {
    val vm: MapViewModel = viewModel()
    val counts by vm.counts.collectAsStateWithLifecycleCompat()
    val context = LocalContext.current
    val model = remember { ChinaMapData.load(context) }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .padding(horizontal = 16.dp),
    ) {
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("走过的版图", style = MaterialTheme.typography.headlineLarge)
                val litCount = com.guikesong.app.core.geo.ChinaProvinces.all.count { p ->
                    (counts.firstOrNull { it.provinceId == p.id }?.cnt ?: 0) > 0
                }
                Text(
                    "已点亮 $litCount/34 · 去过哪个省，哪个省亮",
                    style = MaterialTheme.typography.bodyMedium,
                    color = CaptionGray,
                )
            }
            Button(onClick = onOpenGuizhou) { Text("我的贵州") }
        }
        Spacer(Modifier.height(10.dp))

        if (model == null) {
            Text("地图素材缺失", style = MaterialTheme.typography.bodyMedium, color = CaptionGray)
        } else {
            ChinaMap(
                model = model,
                countOf = { pid -> counts.firstOrNull { it.provinceId == pid }?.cnt ?: 0 },
                onOpenChapter = onOpenChapter,
            )
            Spacer(Modifier.height(10.dp))
            // 图例
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                LegendDot(UnlitGray, "未点亮")
                LegendDot(Amber1, "1+")
                LegendDot(Amber2, "5+")
                LegendDot(Amber3, "15+")
            }
            Spacer(Modifier.height(8.dp))
            Text(
                "占位素材，发布前替换审图号标准地图（§3.4 合规红线）",
                style = MaterialTheme.typography.bodySmall,
                color = CaptionGray,
            )
        }
    }
}

@Composable
private fun LegendDot(color: Color, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        androidx.compose.foundation.Canvas(Modifier.size(12.dp)) {
            drawCircle(color)
        }
        Spacer(Modifier.size(4.dp))
        Text(label, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
    }
}

@Composable
private fun ChinaMap(
    model: ChinaMapData.MapModel,
    countOf: (String) -> Int,
    onOpenChapter: (String) -> Unit,
) {
    // 点亮动效：每省一个 Animatable，首次点亮 600ms 柔和填色
    val progressOf = mutableMapOf<String, Float>()
    model.shapes.forEach { shape ->
        val pid = shape.provinceId ?: return@forEach
        val lit = countOf(pid) > 0
        val anim = remember(pid) { Animatable(if (lit) 1f else 0f) }
        LaunchedEffect(lit) {
            if ((anim.value > 0.5f) != lit) {
                anim.animateTo(if (lit) 1f else 0f, tween(600))
            }
        }
        progressOf[pid] = anim.value
    }

    BoxWithConstraints(Modifier.fillMaxWidth().aspectRatio(model.viewWidth / model.viewHeight)) {
        val density = LocalDensity.current
        val widthPx = with(density) { constraints.maxWidth.toFloat() }
        val heightPx = with(density) { constraints.maxHeight.toFloat() }
        val scale = min(widthPx / model.viewWidth, heightPx / model.viewHeight)

        Canvas(
            Modifier
                .fillMaxSize()
                .pointerInput(model, countsKey(countOf)) {
                    detectTapGestures { offset: Offset ->
                        val vx = (offset.x / scale).toInt()
                        val vy = (offset.y / scale).toInt()
                        val hit = model.shapes.firstOrNull { it.region.contains(vx, vy) }
                        val pid = hit?.provinceId
                        if (pid != null && countOf(pid) > 0) onOpenChapter(pid)
                    }
                },
        ) {
            withTransform({ scale(scale, scale, Offset.Zero) }) {
                model.shapes.forEach { shape ->
                    val composePath = shape.path.asComposePath()
                    val pid = shape.provinceId
                    val count = pid?.let(countOf) ?: 0
                    val progress = pid?.let(progressOf::get) ?: 0f
                    val tier = when {
                        count <= 0 -> UnlitGray
                        count < 5 -> Amber1
                        count < 15 -> Amber2
                        else -> Amber3
                    }
                    // 点亮填色 + 0.5px 省界线
                    drawPath(composePath, color = lerp(UnlitGray, tier, progress))
                    drawPath(composePath, color = BorderGray, style = Stroke(width = 0.5f))
                }
            }
        }
    }
}

/** 让 pointerInput 在点亮数据变化时重建（捕获最新 countOf） */
@Composable
private fun countsKey(countOf: (String) -> Int): Int {
    var hash = 1
    com.guikesong.app.core.geo.ChinaProvinces.all.forEach { hash = 31 * hash + countOf(it.id) }
    return hash
}
