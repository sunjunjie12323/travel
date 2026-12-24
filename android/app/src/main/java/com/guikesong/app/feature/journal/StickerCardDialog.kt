package com.guikesong.app.feature.journal

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Favorite
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import com.guikesong.app.core.geo.ChinaProvinces
import com.guikesong.app.core.geo.PoiRepository
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.data.repo.StickerRepository
import com.guikesong.app.ui.theme.AccentGreen
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.InkGray
import com.guikesong.app.ui.theme.PaperCard
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val CtaOrange = Color(0xFFE8724A)
private val HeartRed = Color(0xFFE85D5D)

class StickerCardViewModel : ViewModel() {
    private val repo = ServiceLocator.stickerRepo
    val globalMute: StateFlow<Boolean> = ServiceLocator.settingsRepo.globalMute
        .stateIn(viewModelScope, SharingStarted.Eagerly, false)

    fun toggleFavorite(id: String) = viewModelScope.launch { repo.toggleFavorite(id) }
    fun toggleMuted(id: String) = viewModelScope.launch { repo.toggleMuted(id) }
    fun updateMessage(id: String, msg: String) = viewModelScope.launch { repo.updateMessage(id, msg) }
    fun cycleStyle(sticker: Sticker) = viewModelScope.launch { repo.updateStyle(sticker.id, (sticker.styleId + 1) % 7) }
    fun softDelete(id: String) = viewModelScope.launch { repo.softDelete(id) }
}

/**
 * 悬浮卡（设计稿 draft_10/12）：
 * 左 LIVE 播放（LIVE 3s 标 + 声波条 + 播放键），
 * 右 IP + 地点/时间/标签 + 我的说明（备注）+ 收藏 + 编辑备注/关闭。
 */
@Composable
fun StickerCardDialog(
    stickers: List<Sticker>,
    initialId: String,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val vm: StickerCardViewModel = viewModel()
    val filesDir = remember { ServiceLocator.appContext.filesDir }

    var currentIndex by remember { mutableIntStateOf(stickers.indexOfFirst { it.id == initialId }.coerceAtLeast(0)) }
    val sticker = stickers.getOrNull(currentIndex) ?: run { onDismiss(); return }
    val globalMute by vm.globalMute.collectAsStateWithLifecycleCompat()

    var playing by remember { mutableStateOf(true) }
    var confirmDelete by remember { mutableStateOf(false) }
    var framePicker by remember { mutableStateOf(false) }
    // 「换一帧」（§3.2 用户兜底）：FramePickerDialog 早已实现但一直没有入口（KNOWN_ISSUES P2#6）
    if (framePicker) {
        FramePickerDialog(
            sticker = sticker,
            onDismiss = { framePicker = false },
            onApplied = { framePicker = false },
        )
    }
    var menuOpen by remember { mutableStateOf(false) }
    var editNote by remember { mutableStateOf(false) }
    var noteText by remember { mutableStateOf(sticker.message) }

    val player = remember { ExoPlayer.Builder(context).build() }
    DisposableEffect(Unit) { onDispose { player.release() } }
    LaunchedEffect(sticker.id) {
        playing = true
        noteText = sticker.message
        player.setMediaItem(MediaItem.fromUri(android.net.Uri.fromFile(File(filesDir, sticker.videoPath))))
        player.prepare()
        player.playWhenReady = true
    }
    LaunchedEffect(sticker.muted, globalMute) {
        player.volume = if (sticker.muted || globalMute) 0f else 1f
    }
    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) playing = false
            }
        }
        player.addListener(listener)
        onDispose { player.removeListener(listener) }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth(0.92f)
                .fillMaxHeight(0.78f),
            shape = RoundedCornerShape(18.dp),
            color = PaperCard,
            tonalElevation = 6.dp,
        ) {
            Column(Modifier.fillMaxSize().padding(16.dp)) {
                // 上半：左 Live + 右信息
                Row(Modifier.weight(1f)) {
                    // 左：Live 原片
                    Box(
                        Modifier
                            .weight(0.55f)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color.Black),
                    ) {
                        AndroidView(
                            factory = { ctx ->
                                PlayerView(ctx).apply {
                                    this.player = player
                                    useController = false
                                }
                            },
                            modifier = Modifier.fillMaxSize(),
                        )
                        // LIVE 3s 标
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = CtaOrange,
                            modifier = Modifier.align(Alignment.TopStart).padding(8.dp),
                        ) {
                            Text(
                                "LIVE 3s",
                                color = Color.White,
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                            )
                        }
                        if (!playing) {
                            // 播完：封面 + 重播
                            Box(
                                Modifier
                                    .fillMaxSize()
                                    .clickable {
                                        player.seekTo(0)
                                        player.play()
                                        playing = true
                                    },
                            ) {
                                AsyncImage(
                                    model = File(filesDir, sticker.cutoutPath ?: sticker.keyframePath),
                                    contentDescription = "封面",
                                    contentScale = ContentScale.Fit,
                                    modifier = Modifier.fillMaxSize(),
                                )
                                Icon(
                                    Icons.Outlined.PlayArrow,
                                    contentDescription = "重播",
                                    tint = Color.White,
                                    modifier = Modifier
                                        .align(Alignment.Center)
                                        .size(56.dp)
                                        .background(Color(0x66000000), CircleShape)
                                        .padding(10.dp),
                                )
                            }
                        }
                        // 声波条（装饰）
                        Row(
                            Modifier
                                .align(Alignment.BottomCenter)
                                .padding(bottom = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            val bars = listOf(6, 12, 18, 10, 16, 8, 14, 20, 9, 15, 7, 12, 17, 10, 6)
                            bars.forEach { h ->
                                Box(
                                    Modifier
                                        .width(2.dp)
                                        .height(if (playing) h.dp else 4.dp)
                                        .background(Color.White.copy(alpha = 0.85f), RoundedCornerShape(1.dp)),
                                )
                            }
                        }
                    }

                    // 右：信息卡
                    Column(Modifier.weight(0.45f).fillMaxHeight().padding(start = 14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            AsyncImage(
                                model = "file:///android_asset/draft/mascot_cam.png",
                                contentDescription = null,
                                contentScale = ContentScale.Fit,
                                modifier = Modifier.size(40.dp),
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                sticker.placeDetail ?: sticker.poiId?.let { id ->
                                    PoiRepository.load(context).firstOrNull { it.id == id }?.name
                                } ?: "${ChinaProvinces.nameOf(sticker.provinceId)}的一刻",
                                style = MaterialTheme.typography.titleLarge,
                                modifier = Modifier.weight(1f),
                            )
                            IconButton(onClick = { vm.toggleFavorite(sticker.id) }) {
                                Icon(
                                    if (sticker.isFavorite) Icons.Outlined.Favorite else Icons.Outlined.FavoriteBorder,
                                    contentDescription = "收藏",
                                    tint = if (sticker.isFavorite) HeartRed else CaptionGray,
                                )
                            }
                            Box {
                                IconButton(onClick = { menuOpen = true }) {
                                    Icon(Icons.Outlined.MoreVert, contentDescription = "更多")
                                }
                                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                                    DropdownMenuItem(
                    text = { Text("换一帧") },
                    enabled = sticker.videoPath.isNotBlank(),
                    onClick = { menuOpen = false; framePicker = true },
                )
                DropdownMenuItem(text = { Text("换画风") }, onClick = { vm.cycleStyle(sticker); menuOpen = false })
                                    DropdownMenuItem(text = { Text(if (sticker.muted) "取消静音" else "静音此张") }, onClick = { vm.toggleMuted(sticker.id); menuOpen = false })
                                    DropdownMenuItem(text = { Text("删除") }, onClick = { menuOpen = false; confirmDelete = true })
                                }
                            }
                        }

                        InfoLine("📍", listOfNotNull("中国", ChinaProvinces.nameOf(sticker.provinceId), sticker.city).joinToString(" · "))
                        InfoLine("🕐", SimpleDateFormat("yyyy.MM.dd HH:mm", Locale.CHINA).format(Date(sticker.takenAt)))
                        val persons = StickerRepository.parseTags(sticker.personTags)
                        if (persons.isNotEmpty()) InfoLine("👥", persons.joinToString("、"))
                        val poi = remember(sticker.poiId) {
                            sticker.poiId?.let { id -> PoiRepository.load(context).firstOrNull { it.id == id } }
                        }
                        if (poi != null && poi.oneLiner.isNotBlank()) {
                            Spacer(Modifier.height(4.dp))
                            Text(poi.oneLiner, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                        }

                        Spacer(Modifier.height(10.dp))
                        Text("我的说明", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = Color(0x0A000000),
                            modifier = Modifier.fillMaxWidth().weight(1f),
                        ) {
                            BasicTextField(
                                value = noteText,
                                onValueChange = {
                                    if (it.length <= 200) {
                                        noteText = it
                                        vm.updateMessage(sticker.id, it)
                                    }
                                },
                                textStyle = MaterialTheme.typography.bodyLarge,
                                modifier = Modifier.fillMaxSize().padding(10.dp),
                                decorationBox = { inner ->
                                    if (noteText.isEmpty()) {
                                        Text("写点此刻想说的话…", style = MaterialTheme.typography.bodyMedium, color = CaptionGray)
                                    }
                                    inner()
                                },
                            )
                        }
                    }
                }

                Spacer(Modifier.height(12.dp))
                // 底部按钮 + 连续回忆
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = { if (currentIndex > 0) currentIndex-- }, enabled = currentIndex > 0) {
                        Text("‹ 上一张")
                    }
                    Spacer(Modifier.weight(1f))
                    OutlinedButton(onClick = { editNote = true }) { Text("编辑备注") }
                    Spacer(Modifier.width(8.dp))
                    Button(
                        onClick = onDismiss,
                        colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
                    ) { Text("关闭", color = Color.White) }
                    Spacer(Modifier.weight(1f))
                    TextButton(
                        onClick = { if (currentIndex < stickers.lastIndex) currentIndex++ },
                        enabled = currentIndex < stickers.lastIndex,
                    ) { Text("下一张 ›") }
                }
            }
        }
    }

    if (editNote) {
        AlertDialog(
            onDismissRequest = { editNote = false },
            title = { Text("编辑备注") },
            text = {
                BasicTextField(
                    value = noteText,
                    onValueChange = {
                        if (it.length <= 200) {
                            noteText = it
                            vm.updateMessage(sticker.id, it)
                        }
                    },
                    textStyle = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(120.dp)
                        .background(Color(0x0A000000), RoundedCornerShape(8.dp))
                        .padding(10.dp),
                )
            },
            confirmButton = { TextButton(onClick = { editNote = false }) { Text("写好啦") } },
        )
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("这页记忆要撕掉吗？") },
            text = { Text("贴纸会进回收站，30 天内可恢复。") },
            confirmButton = {
                TextButton(onClick = {
                    vm.softDelete(sticker.id)
                    confirmDelete = false
                    onDismiss()
                }) { Text("撕掉") }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("再想想") } },
        )
    }
}

@Composable
private fun InfoLine(icon: String, text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
        Text(icon, style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.width(6.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium, color = InkGray)
    }
}
