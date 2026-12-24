package com.guikesong.app.feature.home

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.ui.theme.Radius
import com.guikesong.app.ui.theme.Spacing
import com.guikesong.app.data.trip.TripAggregator
import com.guikesong.app.data.trip.TripSummary
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.PaperWhite
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File

class DeskViewModel : ViewModel() {
    val deskStickers: StateFlow<List<Sticker>> = ServiceLocator.stickerRepo.observeDesk()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val recent: StateFlow<List<Sticker>> = ServiceLocator.stickerRepo.observeAllStickers()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val lockRotation: StateFlow<Boolean> = ServiceLocator.settingsRepo.lockRotation
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), false)

    /** 最近一次旅行（Trip 与 web 端同一规则）：首页回答"我现在在干嘛" */
    val currentTrip: StateFlow<TripSummary?> = ServiceLocator.stickerRepo.observeAllStickers()
        .map { list ->
            TripAggregator.current(
                list.map {
                    TripAggregator.Point(
                        id = it.id,
                        takenAtMs = it.takenAt,
                        province = it.provinceId,
                        city = it.city,
                    )
                }
            )
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    fun filesDir(): File = ServiceLocator.appContext.filesDir
}

private val CtaOrange = Color(0xFFE8724A)

/** 首页（设计稿 draft_11/06）：我的旅行手账 + 真书 + 新贴纸英雄卡 + 最近贴纸 + 拍一段 */
@Composable
fun DeskScreen(onGoShoot: () -> Unit) {
    val vm: DeskViewModel = viewModel()
    val deskStickers by vm.deskStickers.collectAsStateWithLifecycleCompat()
    val recent by vm.recent.collectAsStateWithLifecycleCompat()
    val currentTrip by vm.currentTrip.collectAsStateWithLifecycleCompat()
    val lockRotation by vm.lockRotation.collectAsStateWithLifecycleCompat()

    var opened by remember { mutableStateOf(false) }
    var pendingStickerId by remember { mutableStateOf<String?>(null) }

    // 真·翻书：封面绕书脊 180° 掀起（前 55% 时长），内页接棒翻开（后 45%）
    val openAnim = remember { Animatable(0f) }
    LaunchedEffect(opened) {
        openAnim.animateTo(
            if (opened) 1f else 0f,
            tween(950, easing = androidx.compose.animation.core.FastOutSlowInEasing),
        )
    }
    val p = openAnim.value
    val coverProgress = (p / 0.55f).coerceIn(0f, 1f)   // 封面阶段
    val pageProgress = ((p - 0.55f) / 0.45f).coerceIn(0f, 1f) // 内页阶段

    Box(Modifier.fillMaxSize().background(PaperWhite)) {
        // 首页静态内容（封面开始掀时整体快速淡出，但保留位置参考）
        if (p < 0.4f) {
            HomeClosedView(
                currentTrip = currentTrip,
                deskStickers = deskStickers,
                recent = recent,
                filesDir = vm.filesDir(),
                openProgress = (p / 0.4f).coerceIn(0f, 1f),
                onOpenBook = { opened = true },
                onPlaceSticker = { sticker ->
                    pendingStickerId = sticker.id
                    opened = true
                },
                onRecentClick = { sticker ->
                    if (!sticker.placed) pendingStickerId = sticker.id
                    opened = true
                },
                onGoShoot = onGoShoot,
                lockRotation = lockRotation,
            )
        }

        // 内页：封面掀过一半后从左侧翻入摊平
        if (pageProgress > 0.01f) {
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        val q = pageProgress
                        rotationY = (1f - q) * 80f
                        transformOrigin = TransformOrigin(0f, 0.5f)
                        alpha = q
                        cameraDistance = 18f
                        // 摊平时轻微回弹放大
                        val settle = if (q > 0.8f) 1f + (1f - q) * 0.06f else 1f
                        scaleX = settle
                        scaleY = settle
                    },
            ) {
                BookVolumeScreen(
                    pendingStickerId = pendingStickerId,
                    onPendingConsumed = { pendingStickerId = null },
                    onClose = { opened = false },
                )
            }
        }

        // 封面：绕左书脊掀起 0→-180°（强透视），中途抬起放大 + 翻折面光照变化
        if (p in 0.01f..0.995f) {
            val coverRot = -180f * coverProgress
            val lift = kotlin.math.sin(coverProgress * Math.PI).toFloat()
            // 地面投影：掀得越高，影子越淡越缩
            Box(
                Modifier
                    .align(Alignment.Center)
                    .offset(y = 190.dp)
                    .size(width = (260 * (1f - lift * 0.35f)).dp, height = 26.dp)
                    .background(
                        Color.Black.copy(alpha = 0.16f * (1f - lift * 0.7f)),
                        androidx.compose.foundation.shape.CircleShape,
                    ),
            )
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        rotationY = coverRot
                        transformOrigin = TransformOrigin(0f, 0.5f)
                        cameraDistance = 8f // 强透视
                        scaleX = 1f + lift * 0.18f
                        scaleY = 1f + lift * 0.18f
                        translationY = -lift * 46f
                        alpha = if (coverProgress > 0.83f) 1f - (coverProgress - 0.83f) / 0.17f else 1f
                    },
                contentAlignment = Alignment.Center,
            ) {
                Box {
                    AsyncImage(
                        model = "file:///android_asset/draft/book_green.png",
                        contentDescription = null,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxWidth(0.82f),
                    )
                    // 翻折光照：掀起中段封面变暗（背光面），两端恢复
                    Box(
                        Modifier
                            .matchParentSize()
                            .background(Color.Black.copy(alpha = lift * 0.28f)),
                    )
                }
            }
        }
    }
}

@Composable
private fun HomeClosedView(
    deskStickers: List<Sticker>,
    recent: List<Sticker>,
    filesDir: File,
    openProgress: Float,
    onOpenBook: () -> Unit,
    onPlaceSticker: (Sticker) -> Unit,
    onRecentClick: (Sticker) -> Unit,
    onGoShoot: () -> Unit,
    lockRotation: Boolean,
    currentTrip: TripSummary? = null,
) {
    // 书本待机：真 3D 摇摆（绕 X/Y 轴微幅摆动）+ 地面投影联动
    val sway = rememberInfiniteTransition(label = "bookSway")
    val swayT by sway.animateFloat(
        initialValue = 0f, targetValue = (Math.PI * 2).toFloat(),
        animationSpec = infiniteRepeatable(tween(3600, easing = LinearEasing), RepeatMode.Reverse),
        label = "swayT",
    )
    val rotX = kotlin.math.sin(swayT) * 2.5f
    val rotY = kotlin.math.cos(swayT) * 2.5f
    val shadowScale = 1f - kotlin.math.sin(swayT) * 0.04f

    Column(
        Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .graphicsLayer {
                // 封面开掀时首页只做淡出，不做位移（翻书由封面层完成）
                alpha = 1f - openProgress
            }
            .padding(horizontal = 22.dp),
    ) {
        Spacer(Modifier.height(14.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                // 首页标题就是"本次旅行"：Trip 自动聚合，用户不用手工建章节
                Text(currentTrip?.title ?: "我的旅行手账", style = MaterialTheme.typography.headlineLarge)
                Text(
                    "把今天拍到的回忆贴进本子",
                    style = MaterialTheme.typography.bodyMedium,
                    color = CaptionGray,
                )
            }
            AsyncImage(
                model = "file:///android_asset/draft/mascot_cam.png",
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier.size(84.dp),
            )
        }

        // 中央：真书（draft_11 原图），点击翻开；动画开始后藏起静态书（由封面动画层接管）
        Box(
            Modifier
                .fillMaxWidth()
                .weight(1f)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onOpenBook,
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (openProgress < 0.02f) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    AsyncImage(
                        model = "file:///android_asset/draft/book_green.png",
                        contentDescription = "我的旅行绘本",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth(0.82f)
                            .graphicsLayer {
                                rotationX = rotX
                                rotationY = rotY
                                cameraDistance = 10f
                            },
                    )
                    // 地面投影随摇摆呼吸
                    Box(
                        Modifier
                            .size(width = (240 * shadowScale).dp, height = 22.dp)
                            .background(Color.Black.copy(alpha = 0.14f), CircleShape),
                    )
                }
            }
        }

        // 生成后：新贴纸英雄卡（draft_06）
        val hero = deskStickers.firstOrNull()
        if (hero != null) {
            NewStickerHero(
                sticker = hero,
                filesDir = filesDir,
                onOpenBook = onOpenBook,
                onPlace = { onPlaceSticker(hero) },
            )
            Spacer(Modifier.height(10.dp))
        }

        // 最近贴纸
        Text("最近贴纸", style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(8.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            items(recent.take(8), key = { it.id }) { sticker ->
                Box(
                    Modifier
                        .size(64.dp)
                        .rotate(if (lockRotation) 0f else ((sticker.id.hashCode() % 11) - 5).toFloat())
                        .shadow(3.dp, RoundedCornerShape(3.dp))
                        .background(Color.White, RoundedCornerShape(3.dp))
                        .clickable { onRecentClick(sticker) }
                        .padding(4.dp),
                ) {
                    AsyncImage(
                        model = File(filesDir, sticker.cutoutPath ?: sticker.thumbPath),
                        contentDescription = null,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
            if (recent.isEmpty()) {
                item {
                    Text("还没有贴纸，去拍一张吧", style = MaterialTheme.typography.bodyMedium, color = CaptionGray)
                }
            }
        }
        Spacer(Modifier.height(14.dp))

        Button(
            onClick = onGoShoot,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            colors = ButtonDefaults.buttonColors(containerColor = CtaOrange),
            shape = RoundedCornerShape(26.dp),
        ) {
            Text("拍一段", style = MaterialTheme.typography.titleLarge, color = Color.White)
        }
        Spacer(Modifier.height(14.dp))
    }
}

/** 新贴纸英雄卡（draft_06）：新贴纸标签 + LIVE 3s + IP + 双按钮，弹入动画 */
@Composable
private fun NewStickerHero(
    sticker: Sticker,
    filesDir: File,
    onOpenBook: () -> Unit,
    onPlace: () -> Unit,
) {
    val scale = remember { Animatable(0.6f) }
    LaunchedEffect(sticker.id) {
        scale.animateTo(1f, spring(dampingRatio = 0.55f, stiffness = 300f))
    }

    Surface(
        shape = RoundedCornerShape(Radius.lg),
        color = MaterialTheme.colorScheme.surface,
        shadowElevation = 3.dp,
        modifier = Modifier.fillMaxWidth().scale(scale.value),
    ) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier
                        .size(86.dp)
                        .rotate(-3f)
                        .shadow(4.dp, RoundedCornerShape(4.dp))
                        .background(Color.White, RoundedCornerShape(4.dp))
                        .padding(5.dp),
                ) {
                    AsyncImage(
                        model = File(filesDir, sticker.cutoutPath ?: sticker.thumbPath),
                        contentDescription = "新贴纸",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                    Surface(
                        shape = RoundedCornerShape(Radius.sm),
                        color = CtaOrange,
                        modifier = Modifier.align(Alignment.TopStart),
                    ) {
                        Text(
                            "新贴纸",
                            color = Color.White,
                            style = MaterialTheme.typography.labelSmall,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                        )
                    }
                    Text(
                        "LIVE 3s",
                        color = Color.White,
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .background(Color(0x99000000), RoundedCornerShape(6.dp))
                            .padding(horizontal = 5.dp, vertical = 1.dp),
                    )
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("已生成 1 张贴纸", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "点一下，把它放进绘本",
                        style = MaterialTheme.typography.bodyMedium,
                        color = CaptionGray,
                    )
                }
                AsyncImage(
                    model = "file:///android_asset/draft/mascot_cam.png",
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.size(64.dp),
                )
            }
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = onOpenBook,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF7FB3E8)),
                    shape = RoundedCornerShape(22.dp),
                ) { Text("打开绘本", color = Color.White) }
                Button(
                    onClick = onPlace,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = CtaOrange),
                    shape = RoundedCornerShape(22.dp),
                ) { Text("直接贴入", color = Color.White) }
            }
        }
    }
}
