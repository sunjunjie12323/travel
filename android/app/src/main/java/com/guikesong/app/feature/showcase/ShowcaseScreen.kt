package com.guikesong.app.feature.showcase

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.feature.journal.StickerCardDialog
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.CorkBrown
import com.guikesong.app.ui.theme.HandwritingFamily
import com.guikesong.app.ui.theme.InkGray
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File
import kotlin.math.roundToInt

class ShowcaseViewModel : ViewModel() {
    private val repo = ServiceLocator.stickerRepo
    val favorites: StateFlow<List<Sticker>> = repo.observeFavorites()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val motto: StateFlow<String> = ServiceLocator.settingsRepo.showcaseMotto
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), "")

    fun setMotto(v: String) = viewModelScope.launch { ServiceLocator.settingsRepo.setShowcaseMotto(v) }
    fun move(id: String, x: Float, y: Float) = viewModelScope.launch { repo.updateShowcasePosition(id, x, y) }
}

/** 展示柜（§4.2：软木板照片墙 + 图钉 + 柜主格言） */
@Composable
fun ShowcaseScreen(onBack: () -> Unit) {
    val vm: ShowcaseViewModel = viewModel()
    val favorites by vm.favorites.collectAsStateWithLifecycleCompat()
    val motto by vm.motto.collectAsStateWithLifecycleCompat()
    val filesDir = remember { ServiceLocator.appContext.filesDir }
    var openedSticker by remember { mutableStateOf<Sticker?>(null) }

    Column(Modifier.fillMaxSize().background(CorkBrown).statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "返回")
            }
            // 柜主格言（≤30 字，手写字）
            BasicTextField(
                value = motto,
                onValueChange = { vm.setMotto(it) },
                textStyle = MaterialTheme.typography.headlineMedium.copy(fontFamily = HandwritingFamily),
                modifier = Modifier.fillMaxWidth().padding(end = 20.dp),
                decorationBox = { inner ->
                    if (motto.isEmpty()) {
                        Text("写一句柜主格言…", style = MaterialTheme.typography.headlineMedium, color = InkGray.copy(alpha = 0.4f))
                    }
                    inner()
                },
            )
        }

        BoxWithConstraints(Modifier.fillMaxSize().padding(10.dp)) {
            val density = LocalDensity.current
            val widthPx = constraints.maxWidth
            val heightPx = constraints.maxHeight

            if (favorites.isEmpty()) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(
                        "心头好钉在这里\n悬浮卡里点小心心就好",
                        style = MaterialTheme.typography.titleLarge,
                        color = InkGray.copy(alpha = 0.55f),
                    )
                }
            }

            favorites.forEach { sticker ->
                var x by remember(sticker.id, sticker.showcaseX) { mutableStateOf(sticker.showcaseX ?: 0.5f) }
                var y by remember(sticker.id, sticker.showcaseY) { mutableStateOf(sticker.showcaseY ?: 0.4f) }
                val sizePx = with(density) { 120.dp.roundToPx() }

                Box(
                    Modifier
                        .offset {
                            IntOffset(
                                (x * widthPx - sizePx / 2).roundToInt(),
                                (y * heightPx - sizePx / 2).roundToInt(),
                            )
                        }
                        .size(120.dp),
                ) {
                    AsyncImage(
                        model = File(filesDir, sticker.cutoutPath ?: sticker.thumbPath),
                        contentDescription = null,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxSize()
                            .rotate(sticker.rotation)
                            .shadow(2.dp, RoundedCornerShape(2.dp))
                            .pointerInput(sticker.id) {
                                detectDragGestures(
                                    onDragEnd = { vm.move(sticker.id, x, y) },
                                ) { change, drag ->
                                    change.consume()
                                    x = (x + drag.x / widthPx).coerceIn(0.05f, 0.95f)
                                    y = (y + drag.y / heightPx).coerceIn(0.05f, 0.95f)
                                }
                            }
                            .pointerInput(sticker.id) {
                                detectTapGestures(onTap = { openedSticker = sticker })
                            },
                    )
                    // 图钉
                    Box(
                        Modifier
                            .align(Alignment.TopCenter)
                            .size(10.dp)
                            .background(Color(0xFFC05B4D), CircleShape),
                    )
                }
            }
        }
    }

    openedSticker?.let { current ->
        StickerCardDialog(
            stickers = favorites,
            initialId = current.id,
            onDismiss = { openedSticker = null },
        )
    }
}
