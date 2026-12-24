package com.guikesong.app.feature.journal

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Collections
import androidx.compose.material.icons.outlined.SwapVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.guikesong.app.core.geo.ChinaProvinces
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.Province
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.data.repo.StickerRepository
import com.guikesong.app.ui.theme.Amber1
import com.guikesong.app.ui.theme.Amber2
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.CorkBrown
import com.guikesong.app.ui.theme.Radius
import com.guikesong.app.ui.theme.Spacing
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/**
 * 目录行（§3.3：省名 · N 次到访 · M 张）。
 * 「到访次数」用「贴纸落在不同自然日的天数」近似——Visit 实体至今只在表里躺着，
 * 与 Web 端同口径；真正的到访批次（Visit）留给 §3.3「同省多次到访分小节」。
 */
data class ChapterRow(
    val provinceId: String,
    val name: String,
    val visits: Int,
    val count: Int,
    val firstAt: Long,
    val lastAt: Long,
    val sortOrder: Int,
    val coverColor: Int?,
) {
    /** 到访时间段（§3.3 章节扉页）：同月只写一个「yyyy.MM」。 */
    val dateRange: String
        get() {
            val fmt = SimpleDateFormat("yyyy.MM", Locale.CHINA)
            val first = fmt.format(Date(firstAt))
            val last = fmt.format(Date(lastAt))
            return if (first == last) first else "$first — $last"
        }
}

/**
 * 章节归组（§3.3 章节单位 = **省**，34 个省级行政区，直辖市同级）：
 * 只列有贴纸的省；顺序 = Province.sortOrder（目录排序写入），未排序过时就是首次到达时间。
 */
fun buildChapters(provinces: List<Province>, stickers: List<Sticker>): List<ChapterRow> {
    val dayFormat = SimpleDateFormat("yyyy-MM-dd", Locale.CHINA)
    val byProvince = stickers.groupBy { it.provinceId }
    return provinces.mapNotNull { province ->
        val own = byProvince[province.id].orEmpty()
        if (own.isEmpty()) return@mapNotNull null
        ChapterRow(
            provinceId = province.id,
            name = province.name.ifBlank { ChinaProvinces.nameOf(province.id) },
            visits = own.map { dayFormat.format(Date(it.takenAt)) }.distinct().size,
            count = own.size,
            firstAt = own.minOf { it.takenAt },
            lastAt = own.maxOf { it.takenAt },
            sortOrder = province.sortOrder,
            coverColor = province.coverColor,
        )
    }.sortedWith(compareBy({ it.sortOrder }, { it.firstAt }))
}

class JournalViewModel : ViewModel() {
    private val repo: StickerRepository = ServiceLocator.stickerRepo
    val provinces: StateFlow<List<Province>> = repo.observeProvinces()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val stickers: StateFlow<List<Sticker>> = repo.observeAllStickers()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    /** 目录排序落库（§3.3 可拖动排序） */
    fun applyOrder(orderedIds: List<String>) = viewModelScope.launch {
        repo.updateProvinceOrder(orderedIds)
    }
}

/**
 * 目录页（§3.3 首屏）：省名 · N 次到访 · M 张，点行进入该省章节。
 * 书里那一页由 [com.guikesong.app.feature.home.PageBitmapRenderer.renderToc] 画成真实书页，
 * 这里是与它同数据的独立列表页（书还没翻开时也能看目录、能排序）。
 */
@Composable
fun JournalScreen(
    onOpenChapter: (String) -> Unit,
    onBack: () -> Unit,
    onOpenShowcase: () -> Unit = {},
) {
    val vm: JournalViewModel = viewModel()
    val provinces by vm.provinces.collectAsStateWithLifecycleCompat()
    val stickers by vm.stickers.collectAsStateWithLifecycleCompat()
    val rows = remember(provinces, stickers) { buildChapters(provinces, stickers) }
    var sorting by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().statusBarsPadding().padding(horizontal = Spacing.x5)) {
        Spacer(Modifier.height(Spacing.x2))
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "返回")
            }
            Text("目录", style = MaterialTheme.typography.headlineLarge, modifier = Modifier.weight(1f))
            if (rows.size > 1) {
                IconButton(onClick = { sorting = true }) {
                    Icon(Icons.Outlined.SwapVert, contentDescription = "目录排序")
                }
            }
            IconButton(onClick = onOpenShowcase) {
                Icon(Icons.Outlined.Collections, contentDescription = "展示柜")
            }
        }
        Text(
            "${rows.size} 个省份 · 按首次到达排序，可拖动改",
            style = MaterialTheme.typography.bodySmall,
            color = CaptionGray,
            modifier = Modifier.padding(start = 14.dp),
        )
        Spacer(Modifier.height(Spacing.x3))

        if (rows.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    // 一张斜贴的样例贴纸：第一眼就是"这是个贴纸手账"
                    Box(
                        Modifier
                            .size(150.dp)
                            .rotate(-5f)
                            .shadow(4.dp, RoundedCornerShape(Radius.sm))
                            .background(Color.White, RoundedCornerShape(Radius.sm))
                            .padding(Spacing.x3),
                    ) {
                        coil.compose.AsyncImage(
                            model = "file:///android_asset/styles/style_4.png",
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                    Spacer(Modifier.height(28.dp))
                    Text("本子还是空的", style = MaterialTheme.typography.headlineMedium)
                    Spacer(Modifier.height(Spacing.x3))
                    Text(
                        "去「拍」下第一张贴纸\n故事从这开始",
                        style = MaterialTheme.typography.titleMedium,
                        color = CaptionGray,
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    )
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(Spacing.x3)) {
                items(rows, key = { it.provinceId }) { row ->
                    ChapterCard(row = row, onClick = { onOpenChapter(row.provinceId) })
                }
            }
        }
    }

    if (sorting) {
        ChapterSortDialog(
            rows = rows,
            onDismiss = { sorting = false },
            onApply = { vm.applyOrder(it) },
        )
    }
}

@Composable
private fun ChapterCard(row: ChapterRow, onClick: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
        shape = RoundedCornerShape(Radius.md),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            // 章节色条（贴纸越多越浓）
            Box(
                Modifier
                    .width(6.dp)
                    .height(76.dp)
                    .background(
                        when {
                            row.count < 5 -> Amber1
                            row.count < 15 -> Amber2
                            else -> Amber3
                        },
                        RoundedCornerShape(topStart = 16.dp, bottomStart = 16.dp),
                    ),
            )
            Column(Modifier.weight(1f).padding(18.dp)) {
                Text(row.name, style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(Spacing.x1))
                Text(
                    "${row.visits} 次到访 · ${row.count} 张",
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (row.count > 0) Amber3 else CaptionGray,
                )
                Text(
                    row.dateRange,
                    style = MaterialTheme.typography.bodySmall,
                    color = CaptionGray,
                )
            }
            // 数量徽章
            Box(
                Modifier
                    .padding(end = 18.dp)
                    .size(36.dp)
                    .background(CorkBrown.copy(alpha = 0.45f), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Text("${row.count}", style = MaterialTheme.typography.titleMedium)
            }
        }
    }
}

/**
 * 目录排序（§3.3 可拖动排序）：长按一行上下拖，松手即按当前顺序写入 Province.sortOrder。
 * 行高固定，拖动跨过半行就换位，避免"拖不动一大截"的手感问题。
 */
@Composable
fun ChapterSortDialog(
    rows: List<ChapterRow>,
    onDismiss: () -> Unit,
    onApply: (List<String>) -> Unit,
) {
    var order by remember(rows) { mutableStateOf(rows.map { it.provinceId }) }
    var draggingId by remember { mutableStateOf<String?>(null) }
    var dragOffset by remember { mutableFloatStateOf(0f) }
    val rowHeightPx = with(LocalDensity.current) { 46.dp.toPx() }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("目录排序", style = MaterialTheme.typography.headlineMedium) },
        text = {
            Column {
                Text("长按拖动，改章节先后", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                Spacer(Modifier.height(Spacing.x2))
                Column(Modifier.heightIn(max = 440.dp)) {
                    order.forEachIndexed { index, provinceId ->
                        val row = rows.firstOrNull { it.provinceId == provinceId }
                        if (row != null) {
                            val isDragging = draggingId == provinceId
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .zIndex(if (isDragging) 1f else 0f)
                                    .offset { IntOffset(0, if (isDragging) dragOffset.roundToInt() else 0) }
                                    .background(
                                        if (isDragging) Amber3.copy(alpha = 0.12f) else Color.Transparent,
                                        RoundedCornerShape(Radius.sm),
                                    )
                                    .pointerInput(provinceId) {
                                        detectDragGesturesAfterLongPress(
                                            onDragStart = {
                                                draggingId = provinceId
                                                dragOffset = 0f
                                            },
                                            onDragEnd = {
                                                draggingId = null
                                                dragOffset = 0f
                                            },
                                            onDragCancel = {
                                                draggingId = null
                                                dragOffset = 0f
                                            },
                                            onDrag = { change, amount ->
                                                change.consume()
                                                dragOffset += amount.y
                                                val from = order.indexOf(provinceId)
                                                val threshold = rowHeightPx * 0.6f
                                                if (dragOffset > threshold && from in 0 until order.lastIndex) {
                                                    order = order.toMutableList()
                                                        .also { it.add(from + 1, it.removeAt(from)) }
                                                    dragOffset -= rowHeightPx
                                                } else if (dragOffset < -threshold && from > 0) {
                                                    order = order.toMutableList()
                                                        .also { it.add(from - 1, it.removeAt(from)) }
                                                    dragOffset += rowHeightPx
                                                }
                                            },
                                        )
                                    }
                                    .padding(horizontal = 6.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("≡", style = MaterialTheme.typography.titleLarge, color = CorkBrown)
                                Spacer(Modifier.width(Spacing.x3))
                                Text(
                                    row.name,
                                    style = MaterialTheme.typography.titleMedium,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    "${row.visits} 次 · ${row.count} 张",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = CaptionGray,
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                onApply(order)
                onDismiss()
            }) { Text("按这个顺序") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}

@Composable
internal fun <T> kotlinx.coroutines.flow.StateFlow<T>.collectAsStateWithLifecycleCompat() =
    collectAsStateWithLifecycle()