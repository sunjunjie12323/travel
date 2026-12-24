package com.guikesong.app.feature.journal

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.guikesong.app.core.geo.ChinaProvinces
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.data.repo.StickerRepository
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.PaperCard
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

@kotlin.OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class ChapterViewModel : ViewModel() {
    private val repo: StickerRepository = ServiceLocator.stickerRepo
    private val provinceIdFlow = MutableStateFlow("")

    @Suppress("UNCHECKED_CAST")
    val stickers: StateFlow<List<Sticker>> = provinceIdFlow
        .flatMapLatest { id ->
            if (id.isEmpty()) kotlinx.coroutines.flow.flowOf(emptyList())
            else repo.observeByProvince(id)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    fun init(provinceId: String) {
        provinceIdFlow.value = provinceId
    }

    fun move(id: String, pageNo: Int, x: Float, y: Float, rotation: Float, scale: Float) {
        viewModelScope.launch { repo.updateLayout(id, pageNo, x, y, rotation, scale) }
    }

    fun filesDir(): File = ServiceLocator.appContext.filesDir
}

/** 贴纸页（§3.3：横向翻页 + 长按拖动排版） */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ChapterScreen(provinceId: String, onBack: () -> Unit) {
    val vm: ChapterViewModel = viewModel()
    remember(provinceId) { vm.init(provinceId); provinceId }
    val stickers by vm.stickers.collectAsStateWithLifecycleCompat()

    var openedSticker by remember { mutableStateOf<Sticker?>(null) }

    val pageCount = ((stickers.maxOfOrNull { it.pageNo } ?: 0) + 1).coerceAtLeast(1)
    val pagerState = rememberPagerState(pageCount = { pageCount })

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "返回")
            }
            // 章节扉页信息（§3.3：省名 + 贴纸数）
            Text(
                "${ChinaProvinces.nameOf(provinceId)} · ${stickers.size} 张",
                style = MaterialTheme.typography.headlineMedium,
            )
        }

        HorizontalPager(state = pagerState, modifier = Modifier.fillMaxSize()) { page ->
            JournalPage(
                pageNo = page,
                stickers = stickers.filter { it.pageNo == page },
                filesDir = vm.filesDir(),
                onStickerClick = { openedSticker = it },
                onStickerMoved = { s, x, y -> vm.move(s.id, page, x, y, s.rotation, s.scale) },
            )
        }
    }

    openedSticker?.let { current ->
        StickerCardDialog(
            stickers = stickers,
            initialId = current.id,
            onDismiss = { openedSticker = null },
        )
    }
}

@Composable
private fun JournalPage(
    pageNo: Int,
    stickers: List<Sticker>,
    filesDir: File,
    onStickerClick: (Sticker) -> Unit,
    onStickerMoved: (Sticker, Float, Float) -> Unit,
) {
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .padding(14.dp),
    ) {
        // 纸页
        androidx.compose.foundation.Canvas(modifier = Modifier.fillMaxSize()) {
            drawRoundRect(
                color = PaperCard,
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(18f, 18f),
            )
        }

        if (stickers.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("这一页还空着", style = MaterialTheme.typography.bodyMedium, color = CaptionGray)
            }
        }

        val density = LocalDensity.current
        stickers.forEach { sticker ->
            var x by remember(sticker.id, sticker.posX) { mutableStateOf(sticker.posX) }
            var y by remember(sticker.id, sticker.posY) { mutableStateOf(sticker.posY) }

            val widthPx = constraints.maxWidth
            val heightPx = constraints.maxHeight
            val stickerWidthPx = with(density) { 150.dp.roundToPx() } * sticker.scale

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .offset {
                        IntOffset(
                            (x * widthPx - stickerWidthPx / 2).roundToInt(),
                            (y * heightPx - stickerWidthPx / 2).roundToInt(),
                        )
                    }
                    .width((150 * sticker.scale).dp)
                    .rotate(sticker.rotation)
                    .shadow(3.dp, androidx.compose.foundation.shape.RoundedCornerShape(2.dp))
                    .pointerInput(sticker.id) {
                        detectDragGesturesAfterLongPress(
                            onDragEnd = { onStickerMoved(sticker, x, y) },
                        ) { change, dragAmount ->
                            change.consume()
                            x = (x + dragAmount.x / widthPx).coerceIn(0.05f, 0.95f)
                            y = (y + dragAmount.y / heightPx).coerceIn(0.05f, 0.95f)
                        }
                    },
            ) {
                val imagePath = sticker.cutoutPath ?: sticker.thumbPath
                AsyncImage(
                    model = File(filesDir, imagePath),
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxWidth()
                        .pointerInput(sticker.id) {
                            detectTapGestures(
                                onTap = { onStickerClick(sticker) },
                            )
                        },
                )
                // 落款（§3.2：极小衬线字，排于贴纸下方页面）
                val date = SimpleDateFormat("yyyy.MM", Locale.CHINA).format(Date(sticker.takenAt))
                Text(
                    text = "$date · ${ChinaProvinces.nameOf(sticker.provinceId)}",
                    style = MaterialTheme.typography.labelSmall,
                )
            }
        }
    }
}
