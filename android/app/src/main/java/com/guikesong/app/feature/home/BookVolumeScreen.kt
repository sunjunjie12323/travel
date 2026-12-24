package com.guikesong.app.feature.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.SwapVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.Province
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.feature.journal.ChapterSortDialog
import com.guikesong.app.feature.journal.StickerCardDialog
import com.guikesong.app.feature.journal.buildChapters
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.CorkBrown
import com.guikesong.app.ui.theme.InkGray
import com.guikesong.app.ui.theme.PaperCard
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File
import kotlin.math.roundToInt

/** 页面装饰：0=手绘笔迹 1=表情 2=文字 */
data class Decor(
    val kind: Int,
    val content: String = "",
    val x: Float = 0f,
    val y: Float = 0f,
    val points: List<Offset> = emptyList(),
)

class BookViewModel : ViewModel() {
    private val repo = ServiceLocator.stickerRepo
    val stickers: StateFlow<List<Sticker>> = repo.observeAllStickers()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val desk: StateFlow<List<Sticker>> = repo.observeDesk()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val provinces: StateFlow<List<Province>> = repo.observeProvinces()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val lockRotation: StateFlow<Boolean> = ServiceLocator.settingsRepo.lockRotation
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), false)

    /** 每页的装饰物（key = chapterId|page） */
    val decorations = mutableStateMapOf<String, MutableList<Decor>>()

    fun addDecor(key: String, decor: Decor) {
        decorations.getOrPut(key) { mutableStateListOf() }.add(decor)
    }

    fun move(id: String, pageNo: Int, x: Float, y: Float, rotation: Float, scale: Float) {
        viewModelScope.launch { repo.updateLayout(id, pageNo, x, y, rotation, scale) }
    }

    fun place(id: String, pageNo: Int, x: Float, y: Float) {
        viewModelScope.launch { repo.markPlaced(id, pageNo, x, y) }
    }

    /** 目录排序落库（§3.3：可拖动排序 → Province.sortOrder） */
    fun applyOrder(orderedIds: List<String>) {
        viewModelScope.launch { repo.updateProvinceOrder(orderedIds) }
    }

    fun filesDir(): File = ServiceLocator.appContext.filesDir
}

private const val PAGE_SIZE = 4
private val emojiChoices = listOf("❤️", "⭐", "🌲", "📷", "😄", "🍜", "✨", "🎈")
private val DeskWood = Color(0xFFEDE0C7)

/**
 * 手账本（§3.3）：**首屏是目录页**（省名 · N 次到访 · M 张），点目录行进入该省章节，
 * 章节先出扉页（省名 + 到访时间段 + 贴纸数），再进贴纸页。
 * 章节单位 = 省（34 个省级行政区），不再按 中国/省/市 三级下钻。
 */
@Composable
fun BookVolumeScreen(
    pendingStickerId: String?,
    onPendingConsumed: () -> Unit,
    onClose: () -> Unit,
) {
    val vm: BookViewModel = viewModel()
    val context = LocalContext.current
    val all by vm.stickers.collectAsStateWithLifecycleCompat()
    val desk by vm.desk.collectAsStateWithLifecycleCompat()
    val provinces by vm.provinces.collectAsStateWithLifecycleCompat()
    val lockRotation by vm.lockRotation.collectAsStateWithLifecycleCompat()

    val placed = remember(all) { all.filter { it.placed } }
    val chapters = remember(provinces, all) { buildChapters(provinces, all) }

    // chapter = null → 停在目录页；atCover = true → 停在该章扉页
    var chapterId by remember { mutableStateOf<String?>(null) }
    var atCover by remember { mutableStateOf(false) }
    var currentPage by remember { mutableIntStateOf(0) }
    var sorting by remember { mutableStateOf(false) }

    val chapter = chapters.firstOrNull { it.provinceId == chapterId }
    val chapterStickers = remember(placed, chapterId) {
        placed.filter { it.provinceId == chapterId }
            .sortedWith(compareBy({ it.pageNo }, { it.takenAt }))
    }
    val pageCount = ((chapterStickers.size + PAGE_SIZE - 1) / PAGE_SIZE).coerceAtLeast(1)

    var openedSticker by remember { mutableStateOf<Sticker?>(null) }
    var drawMode by remember { mutableStateOf(false) }
    var stampEmoji by remember { mutableStateOf<String?>(null) }
    var textDialog by remember { mutableStateOf(false) }

    // 拖动中 → 放置预览（虚线框+双指调整）→ 确认放置
    var draggingSticker by remember { mutableStateOf<Sticker?>(null) }
    var dragPos by remember { mutableStateOf(Offset.Zero) }
    var pageOrigin by remember { mutableStateOf(Offset.Zero) }
    var pageSize by remember { mutableStateOf(Offset.Zero) }
    var placingSticker by remember { mutableStateOf<Sticker?>(null) }
    var placingX by remember { mutableStateOf(0.5f) }
    var placingY by remember { mutableStateOf(0.5f) }
    var placingScale by remember { mutableStateOf(1f) }
    var placingRot by remember { mutableStateOf(0f) }

    // 外部传入的待贴贴纸：直接翻到它所属的省章节，并进入"手上"状态
    LaunchedEffect(pendingStickerId, all) {
        val pending = pendingStickerId?.let { id -> all.firstOrNull { it.id == id } } ?: return@LaunchedEffect
        chapterId = pending.provinceId
        atCover = false
        currentPage = pending.pageNo
        draggingSticker = pending
    }

    val pageBitmaps = remember(
        chapters, chapter, chapterStickers, atCover, lockRotation, vm.decorations.size, chapterId, pageCount,
    ) {
        val dir = vm.filesDir()
        val w = 760
        val h = 1030
        when {
            // 目录页（§3.3 首屏）
            chapter == null -> listOf(
                PageBitmapRenderer.renderToc(
                    w, h,
                    chapters.map { TocEntry(it.provinceId, it.name, it.visits, it.count) },
                ),
            )
            // 章节扉页（§3.3：省名 + 到访时间段 + 贴纸数 + 主色底）
            atCover -> listOf(
                PageBitmapRenderer.renderChapter(
                    w, h, chapter.name, chapter.visits, chapter.count, chapter.dateRange, chapter.coverColor,
                ),
            )
            // 贴纸页（每页 2~4 张，落位来自 PageTemplates）
            else -> (0 until pageCount).map { idx ->
                val key = "$chapterId|$idx"
                PageBitmapRenderer.render(
                    context, dir, w, h,
                    chapterStickers.drop(idx * PAGE_SIZE).take(PAGE_SIZE),
                    vm.decorations[key] ?: emptyList(),
                    if (chapterStickers.isEmpty()) "这一页还空着\n从左边把贴纸拖进来" else null,
                    lockRotation,
                )
            }
        }
    }

    Box(Modifier.fillMaxSize().background(DeskWood).statusBarsPadding()) {
        Column(Modifier.fillMaxSize()) {
            // 顶栏：合上 + 回目录 + 章节名 + 目录排序
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(horizontal = 6.dp)) {
                IconButton(onClick = onClose) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "合上")
                }
                if (chapter != null) {
                    TextButton(onClick = {
                        chapterId = null
                        atCover = false
                        currentPage = 0
                    }) { Text("目录") }
                }
                Column(Modifier.weight(1f).padding(horizontal = 4.dp)) {
                    Text(chapter?.name ?: "目录", style = MaterialTheme.typography.titleLarge)
                    Text(
                        when {
                            chapter == null -> "${chapters.size} 个省份 · 点一行进章节"
                            atCover -> "${chapter.visits} 次到访 · ${chapter.count} 张 · ${chapter.dateRange}"
                            else -> "${chapter.visits} 次到访 · ${chapter.count} 张 · 第 ${currentPage + 1}/$pageCount 页"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = CaptionGray,
                    )
                }
                if (chapters.size > 1) {
                    IconButton(onClick = { sorting = true }) {
                        Icon(Icons.Outlined.SwapVert, contentDescription = "目录排序")
                    }
                }
            }

            Row(Modifier.weight(1f).fillMaxWidth()) {
                // 左侧贴纸盘：只在该省的贴纸页出现（目录页/扉页不打扰）
                if (chapter != null && !atCover) {
                    Surface(
                        modifier = Modifier.width(76.dp).fillMaxHeight(),
                        color = CorkBrown.copy(alpha = 0.25f),
                    ) {
                        LazyColumn(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.padding(vertical = 10.dp),
                        ) {
                            item {
                                Text("新贴纸", style = MaterialTheme.typography.labelSmall, color = CaptionGray)
                            }
                            items(desk, key = { it.id }) { sticker ->
                                Box(
                                    Modifier
                                        .size(58.dp)
                                        .rotate(if (lockRotation) 0f else ((sticker.id.hashCode() % 9) - 4).toFloat())
                                        .shadow(2.dp, RoundedCornerShape(3.dp))
                                        .background(Color.White, RoundedCornerShape(3.dp))
                                        .pointerInput(sticker.id) {
                                            detectDragGestures(
                                                onDragStart = { start ->
                                                    draggingSticker = sticker
                                                    dragPos = start
                                                },
                                                onDrag = { change, dragAmount ->
                                                    change.consume()
                                                    dragPos += dragAmount
                                                },
                                                onDragEnd = {
                                                    val lx = dragPos.x - pageOrigin.x
                                                    val ly = dragPos.y - pageOrigin.y
                                                    if (lx > 0 && ly > 0 && lx < pageSize.x && ly < pageSize.y) {
                                                        placingSticker = sticker
                                                        placingX = (lx / pageSize.x).coerceIn(0.05f, 0.95f)
                                                        placingY = (ly / pageSize.y).coerceIn(0.05f, 0.95f)
                                                        placingScale = 1f
                                                        placingRot = 0f
                                                    }
                                                    draggingSticker = null
                                                },
                                            )
                                        }
                                        .padding(3.dp),
                                ) {
                                    AsyncImage(
                                        model = File(vm.filesDir(), sticker.cutoutPath ?: sticker.thumbPath),
                                        contentDescription = null,
                                        contentScale = ContentScale.Fit,
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                }
                            }
                            if (desk.isEmpty()) {
                                item {
                                    Text(
                                        "拍出来的贴纸\n先落在这里",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = CaptionGray,
                                    )
                                }
                            }
                        }
                    }
                }

                // 单页书：真 3D 翻页（StPageFlip 引擎）
                FlipbookWebView(
                    pages = pageBitmaps,
                    keepPage = currentPage,
                    drawMode = drawMode,
                    onFlip = { currentPage = it },
                    onPageClick = { nx, ny ->
                        when {
                            // 目录页：点行进入该省章节（扉页）
                            chapter == null -> {
                                val index = PageBitmapRenderer.tocRowIndexAt(ny, chapters.size)
                                val row = index?.let { chapters.getOrNull(it) }
                                if (row != null) {
                                    chapterId = row.provinceId
                                    atCover = true
                                    currentPage = 0
                                }
                            }
                            // 扉页：点一下进贴纸页
                            atCover -> {
                                atCover = false
                                currentPage = 0
                            }
                            else -> {
                                val hit = chapterStickers.drop(currentPage * PAGE_SIZE).take(PAGE_SIZE)
                                    .firstOrNull { s ->
                                        val hw = 0.17f * s.scale
                                        nx > s.posX - hw && nx < s.posX + hw &&
                                            ny > s.posY - hw && ny < s.posY + hw
                                    }
                                if (hit != null) {
                                    openedSticker = hit
                                } else if (stampEmoji != null) {
                                    val key = "$chapterId|$currentPage"
                                    vm.addDecor(key, Decor(kind = 1, content = stampEmoji!!, x = nx, y = ny))
                                }
                            }
                        }
                    },
                    onDrawPath = { pts ->
                        val key = "$chapterId|$currentPage"
                        vm.addDecor(key, Decor(kind = 0, points = pts.map { Offset(it.first, it.second) }))
                    },
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .onGloballyPositioned {
                            pageOrigin = it.positionInRoot()
                            pageSize = Offset(it.size.width.toFloat(), it.size.height.toFloat())
                        },
                )
            }

            // 底部工具条：只在贴纸页可用（目录/扉页不需要画笔表情文字）
            if (chapter != null && !atCover) {
                Surface(color = PaperCard, tonalElevation = 2.dp) {
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 6.dp),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                    ) {
                        ToolButton("画笔", drawMode) {
                            drawMode = !drawMode
                            if (drawMode) stampEmoji = null
                        }
                        ToolButton("表情", stampEmoji != null) {
                            textDialog = false
                            stampEmoji = if (stampEmoji == null) emojiChoices.first() else null
                        }
                        ToolButton("文字", false) { textDialog = true }
                    }
                }
                // 表情选择行
                if (stampEmoji != null) {
                    Surface(color = PaperCard) {
                        Row(
                            Modifier.fillMaxWidth().padding(bottom = 8.dp),
                            horizontalArrangement = Arrangement.SpaceEvenly,
                        ) {
                            emojiChoices.forEach { e ->
                                Text(
                                    e,
                                    fontSize = 26.sp,
                                    modifier = Modifier
                                        .background(
                                            if (stampEmoji == e) Amber3.copy(alpha = 0.2f) else Color.Transparent,
                                            RoundedCornerShape(8.dp),
                                        )
                                        .clickable { stampEmoji = e }
                                        .padding(6.dp),
                                )
                            }
                        }
                    }
                }
            }
        }

        // 拖拽中的贴纸影子（跟随手指）
        draggingSticker?.let { sticker ->
            Box(
                Modifier
                    .zIndex(10f)
                    .offset { IntOffset(dragPos.x.roundToInt() - 70, dragPos.y.roundToInt() - 70) }
                    .size(80.dp)
                    .rotate(-5f)
                    .shadow(10.dp, RoundedCornerShape(4.dp))
                    .background(Color.White, RoundedCornerShape(4.dp))
                    .padding(5.dp),
            ) {
                AsyncImage(
                    model = File(vm.filesDir(), sticker.cutoutPath ?: sticker.thumbPath),
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }

        // 放置预览：虚线框 + 双指缩放/旋转 + 确认放置（设计稿 draft_02）
        placingSticker?.let { sticker ->
            Box(
                Modifier
                    .zIndex(9f)
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.25f)),
            ) {
                Box(
                    Modifier
                        .align(Alignment.Center)
                        .offset {
                            IntOffset(
                                ((placingX - 0.5f) * pageSize.x).roundToInt(),
                                ((placingY - 0.5f) * pageSize.y).roundToInt(),
                            )
                        }
                        .size((150 * placingScale).dp)
                        .graphicsLayer { rotationZ = placingRot }
                        .dashedBorder(2.dp, Amber3, RoundedCornerShape(10.dp))
                        .pointerInput(sticker.id) {
                            detectTransformGestures { _, pan, zoom, rotation ->
                                placingX = (placingX + pan.x / pageSize.x).coerceIn(0.05f, 0.95f)
                                placingY = (placingY + pan.y / pageSize.y).coerceIn(0.05f, 0.95f)
                                placingScale = (placingScale * zoom).coerceIn(0.6f, 1.8f)
                                placingRot += rotation
                            }
                        }
                        .padding(10.dp),
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        AsyncImage(
                            model = File(vm.filesDir(), sticker.cutoutPath ?: sticker.thumbPath),
                            contentDescription = "放在这里",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.weight(1f),
                        )
                        Text("放在这里", style = MaterialTheme.typography.labelSmall, color = Amber3)
                    }
                }

                Column(
                    Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .background(PaperCard)
                        .padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        "拖动贴纸 · 双指缩放 · 旋转调整",
                        style = MaterialTheme.typography.titleMedium,
                        color = CaptionGray,
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        TextButton(onClick = { placingSticker = null }) { Text("取消") }
                        Button(onClick = {
                            vm.place(sticker.id, currentPage, placingX, placingY)
                            if (sticker.id == pendingStickerId) onPendingConsumed()
                            placingSticker = null
                        }) { Text("确认放置") }
                    }
                }
            }
        }
    }

    if (textDialog) {
        var note by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { textDialog = false },
            title = { Text("写点什么", style = MaterialTheme.typography.titleLarge) },
            text = {
                BasicTextField(
                    value = note,
                    onValueChange = { if (it.length <= 60) note = it },
                    textStyle = MaterialTheme.typography.bodyLarge,
                    decorationBox = { inner ->
                        if (note.isEmpty()) Text("这页想记点什么…", color = CaptionGray)
                        inner()
                    },
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    if (note.isNotBlank()) {
                        val key = "$chapterId|$currentPage"
                        vm.addDecor(key, Decor(kind = 2, content = note, x = 0.5f, y = 0.55f))
                    }
                    textDialog = false
                }) { Text("贴到页上") }
            },
            dismissButton = { TextButton(onClick = { textDialog = false }) { Text("算了") } },
        )
    }

    if (sorting) {
        ChapterSortDialog(
            rows = chapters,
            onDismiss = { sorting = false },
            onApply = { vm.applyOrder(it) },
        )
    }

    openedSticker?.let { current ->
        StickerCardDialog(
            stickers = chapterStickers,
            initialId = current.id,
            onDismiss = { openedSticker = null },
        )
    }
}

/** 虚线边框（放置预览用） */
private fun Modifier.dashedBorder(
    width: androidx.compose.ui.unit.Dp,
    color: Color,
    shape: RoundedCornerShape,
): Modifier = this.then(
    Modifier.drawBehind {
        val strokeWidth = width.toPx()
        val radius = 10.dp.toPx()
        drawRoundRect(
            color = color,
            topLeft = Offset(strokeWidth / 2, strokeWidth / 2),
            size = androidx.compose.ui.geometry.Size(size.width - strokeWidth, size.height - strokeWidth),
            cornerRadius = CornerRadius(radius, radius),
            style = androidx.compose.ui.graphics.drawscope.Stroke(
                width = strokeWidth,
                pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(
                    floatArrayOf(16f, 12f), 0f,
                ),
            ),
        )
    },
)

@Composable
private fun ToolButton(label: String, active: Boolean, onClick: () -> Unit) {
    Text(
        label,
        style = MaterialTheme.typography.titleMedium,
        color = if (active) Amber3 else InkGray,
        modifier = Modifier
            .background(
                if (active) Amber3.copy(alpha = 0.15f) else Color.Transparent,
                RoundedCornerShape(10.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 8.dp),
    )
}