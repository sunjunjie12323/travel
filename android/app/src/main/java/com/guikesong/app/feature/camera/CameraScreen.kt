package com.guikesong.app.feature.camera

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.FlipCameraAndroid
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.guikesong.app.core.geo.ChinaProvinces
import com.guikesong.app.ui.components.ProvincePickerDialog
import com.guikesong.app.core.geo.LocationHelper
import com.guikesong.app.core.geo.PoiRepository
import com.guikesong.app.core.media.StickerProcessor
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.PersonTag
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.AccentGreen
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.CorkBrown
import com.guikesong.app.ui.theme.InkGray
import com.guikesong.app.ui.theme.Radius
import com.guikesong.app.ui.theme.Spacing
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File

private val CtaOrange = Color(0xFFE8724A)

/** 设计稿画风（缩略图轮播） */
private data class StyleOption(val name: String, val styleId: Int, val thumb: String)

private val styleOptions = listOf(
    StyleOption("卡通", 2, "file:///android_asset/draft/style_cartoon.png"),
    StyleOption("相册", 0, "file:///android_asset/draft/style_album.png"),
    StyleOption("油画", 1, "file:///android_asset/draft/style_oil.png"),
    StyleOption("抽象风", 6, "file:///android_asset/draft/style_abstract.png"),
    StyleOption("贴纸风", 3, "file:///android_asset/styles/style_3.png"),
    StyleOption("蜡染", 4, "file:///android_asset/styles/style_4.png"),
    StyleOption("苗绣", 5, "file:///android_asset/styles/style_5.png"),
)

class CameraViewModel : ViewModel() {
    var isRecording by mutableStateOf(false)
    var processing by mutableStateOf(false)
    var pendingVideo by mutableStateOf<File?>(null)
    var frontCamera by mutableStateOf(false)

    var provinceId by mutableStateOf("guizhou")
    var personTags by mutableStateOf(listOf<String>())
    var styleId by mutableStateOf(2) // 设计稿默认卡通
    var message by mutableStateOf("")
    var customTag by mutableStateOf("")
    var cityName by mutableStateOf<String?>(null)

    /** 「最近三次」用过的省份（§3.3）：给省份选择器置顶用 */
    val recentProvinces: StateFlow<List<String>> = ServiceLocator.settingsRepo.recentProvinces
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    /** §3.3 省份选择：写入当前草稿并把该省记入「最近三次」（无定位权限时的手动兜底） */
    fun pickProvince(id: String) {
        provinceId = id
        viewModelScope.launch { ServiceLocator.settingsRepo.pushRecentProvince(id) }
    }

    val topTags: StateFlow<List<PersonTag>> = ServiceLocator.stickerRepo.observeTopPersonTags()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val recent: StateFlow<List<Sticker>> = ServiceLocator.stickerRepo.observeAllStickers()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private var location: LocationHelper.Result? = null

    fun autoLocate(context: Context) {
        viewModelScope.launch {
            val granted = ContextCompat.checkSelfPermission(
                context, Manifest.permission.ACCESS_COARSE_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return@launch
            location = LocationHelper(context).locate()
            location?.provinceId?.let { provinceId = it }
            cityName = location?.city
        }
    }

    fun onVideoReady(context: Context, file: File) {
        pendingVideo = file
    }

    fun discard() {
        pendingVideo?.delete()
        pendingVideo = null
    }

    fun toggleTag(name: String) {
        personTags = when {
            name in personTags -> personTags - name
            personTags.size < 3 -> personTags + name
            else -> personTags
        }
    }

    fun addCustomTag() {
        val t = customTag.trim()
        if (t.isNotEmpty() && t !in personTags && personTags.size < 3) personTags = personTags + t
        customTag = ""
    }

    fun save(context: Context) {
        val video = pendingVideo ?: return
        processing = true
        GenerationBus.working(0.05f)
        viewModelScope.launch {
            val loc = location
            GenerationBus.working(0.15f)
            val poi = loc?.let { PoiRepository.hit(context, it.latitude, it.longitude) }
            val input = StickerProcessor.Input(
                tempVideo = video,
                provinceId = provinceId,
                provinceName = ChinaProvinces.nameOf(provinceId),
                regionCode = poi?.regionCode,
                city = loc?.city,
                placeDetail = loc?.placeDetail,
                latitude = loc?.latitude,
                longitude = loc?.longitude,
                styleId = styleId,
                personTags = personTags,
                message = message,
                poiId = poi?.id,
            )
            GenerationBus.working(0.35f)
            val sticker = runCatching {
                GenerationBus.working(0.6f)
                StickerProcessor(context, ServiceLocator.stickerRepo).process(input)
            }.getOrNull()
            pendingVideo = null
            processing = false
            message = ""
            personTags = emptyList()
            customTag = ""
            if (sticker != null) GenerationBus.done(sticker.id) else GenerationBus.failed()
        }
    }
}

/** 拍摄页（设计稿）：取景器 + 定位条 + 画风轮播 + 大橙快门 + 翻转镜头 + 照片/Live */
@Composable
fun CameraScreen(onStartGenerating: () -> Unit) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val vm: CameraViewModel = viewModel()
    val recent by vm.recent.collectAsStateWithLifecycleCompat()
    val filesDir = remember { ServiceLocator.appContext.filesDir }

    var cameraGranted by remember { mutableStateOf(false) }
    var audioGranted by remember { mutableStateOf(false) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { result ->
        cameraGranted = result[Manifest.permission.CAMERA] == true
        audioGranted = result[Manifest.permission.RECORD_AUDIO] == true
    }

    LaunchedEffect(Unit) {
        val cam = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA)
        if (cam == PackageManager.PERMISSION_GRANTED) {
            cameraGranted = true
            audioGranted = ContextCompat.checkSelfPermission(
                context, Manifest.permission.RECORD_AUDIO,
            ) == PackageManager.PERMISSION_GRANTED
            vm.autoLocate(context)
        } else {
            permissionLauncher.launch(
                arrayOf(
                    Manifest.permission.CAMERA,
                    Manifest.permission.RECORD_AUDIO,
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION,
                ),
            )
        }
    }
    LaunchedEffect(cameraGranted) { if (cameraGranted) vm.autoLocate(context) }

    if (!cameraGranted) {
        Column(
            Modifier.fillMaxSize().padding(32.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("拍的是记忆，需要相机权限", style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.height(Spacing.x4))
            Button(onClick = {
                permissionLauncher.launch(
                    arrayOf(
                        Manifest.permission.CAMERA,
                        Manifest.permission.RECORD_AUDIO,
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION,
                    ),
                )
            }) { Text("授权") }
        }
        return
    }

    val videoCapture = remember {
        val recorder = Recorder.Builder()
            .setQualitySelector(QualitySelector.from(Quality.FHD, FallbackStrategy.lowerQualityOrHigherThan(Quality.SD)))
            .build()
        VideoCapture.withOutput(recorder)
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        // 取景器（随翻转重绑）
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                val previewView = PreviewView(ctx)
                val providerFuture = ProcessCameraProvider.getInstance(ctx)
                providerFuture.addListener({
                    val provider = providerFuture.get()
                    val preview = Preview.Builder().build().also {
                        it.setSurfaceProvider(previewView.surfaceProvider)
                    }
                    runCatching {
                        provider.unbindAll()
                        provider.bindToLifecycle(
                            lifecycleOwner,
                            if (vm.frontCamera) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA,
                            preview, videoCapture,
                        )
                    }
                }, ContextCompat.getMainExecutor(ctx))
                previewView
            },
            update = { },
        )

        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            // 顶部定位条
            Row(
                Modifier.fillMaxWidth().padding(Spacing.x4),
                horizontalArrangement = Arrangement.Center,
            ) {
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = Color.Black.copy(alpha = 0.4f),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                    ) {
                        Icon(
                            Icons.Outlined.LocationOn,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            listOfNotNull("中国", ChinaProvinces.nameOf(vm.provinceId), vm.cityName)
                                .joinToString(" · "),
                            color = Color.White,
                            style = MaterialTheme.typography.titleMedium,
                        )
                    }
                }
            }

            Spacer(Modifier.weight(1f))

            if (vm.isRecording) {
                Text(
                    "LIVE 3s 录制中…",
                    color = Color.White,
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .background(CtaOrange, RoundedCornerShape(Radius.md))
                        .padding(horizontal = 14.dp, vertical = 5.dp),
                )
                Spacer(Modifier.height(Spacing.x3))
            }

            // 画风轮播（设计稿缩略图）
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(Spacing.x3),
                modifier = Modifier.padding(horizontal = 14.dp),
            ) {
                items(styleOptions, key = { it.styleId }) { option ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(
                            Modifier
                                .size(64.dp)
                                .clip(RoundedCornerShape(Radius.md))
                                .border(
                                    width = if (vm.styleId == option.styleId) 3.dp else 0.dp,
                                    color = if (vm.styleId == option.styleId) CtaOrange else Color.Transparent,
                                    shape = RoundedCornerShape(Radius.md),
                                )
                                .clickable { vm.styleId = option.styleId },
                        ) {
                            AsyncImage(
                                model = option.thumb,
                                contentDescription = option.name,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                        Text(
                            option.name,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (vm.styleId == option.styleId) CtaOrange else Color.White,
                        )
                    }
                }
            }
            Spacer(Modifier.height(Spacing.x4))

            // 底部控制行：最近贴纸 / 快门 / 翻转镜头
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 30.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                // 最近贴纸
                val latest = recent.firstOrNull()
                if (latest != null) {
                    Box(
                        Modifier
                            .size(52.dp)
                            .clip(RoundedCornerShape(Radius.md))
                            .background(Color.White),
                    ) {
                        AsyncImage(
                            model = File(filesDir, latest.cutoutPath ?: latest.thumbPath),
                            contentDescription = "最近贴纸",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                } else {
                    Spacer(Modifier.size(52.dp))
                }

                // 大橙快门
                Box(
                    Modifier
                        .size(84.dp)
                        .clip(CircleShape)
                        .background(CtaOrange)
                        .border(4.dp, Color.White, CircleShape)
                        .clickable(enabled = !vm.isRecording && !vm.processing) {
                            val tempFile = File(context.cacheDir, "live_${System.currentTimeMillis()}.mp4")
                            val output = FileOutputOptions.Builder(tempFile).build()
                            val recording = videoCapture.output.prepareRecording(context, output)
                                .apply { if (audioGranted) withAudioEnabled() }
                                .start(ContextCompat.getMainExecutor(context)) { event ->
                                    if (event is VideoRecordEvent.Finalize) {
                                        if (!event.hasError()) vm.onVideoReady(context, tempFile) else tempFile.delete()
                                    }
                                }
                            vm.isRecording = true
                            android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                                runCatching { recording.stop() }
                                vm.isRecording = false
                            }, 3000)
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Outlined.CameraAlt,
                        contentDescription = "拍摄",
                        tint = Color.White,
                        modifier = Modifier.size(36.dp),
                    )
                }

                // 翻转镜头
                Box(
                    Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.4f))
                        .clickable { vm.frontCamera = !vm.frontCamera },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Outlined.FlipCameraAndroid,
                        contentDescription = "翻转镜头",
                        tint = Color.White,
                        modifier = Modifier.size(26.dp),
                    )
                }
            }
            Spacer(Modifier.height(Spacing.x3))

            // 照片 / Live 切换（Live 为本产品核心，照片模式后续开放）
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
            ) {
                Surface(shape = RoundedCornerShape(Radius.md), color = Color.Black.copy(alpha = 0.4f)) {
                    Row(Modifier.padding(4.dp)) {
                        Text(
                            "照片",
                            style = MaterialTheme.typography.titleMedium,
                            color = CaptionGray,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 5.dp),
                        )
                        Text(
                            "Live",
                            style = MaterialTheme.typography.titleMedium,
                            color = Color.White,
                            modifier = Modifier
                                .background(CtaOrange, RoundedCornerShape(Radius.md))
                                .padding(horizontal = 16.dp, vertical = 5.dp),
                        )
                    }
                }
            }
            Spacer(Modifier.height(Spacing.x4))
        }

        // 拍后确认条
        if (vm.pendingVideo != null) {
            ConfirmBar(
                vm = vm,
                modifier = Modifier.align(Alignment.BottomCenter),
                onSaved = onStartGenerating,
            )
        }

        if (vm.processing) {
            Column(
                Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                CircularProgressIndicator(color = CtaOrange)
                Spacer(Modifier.height(Spacing.x2))
                Text("正在贴进手账…", color = Color.White)
            }
        }
    }
}

@Composable
private fun ConfirmBar(vm: CameraViewModel, modifier: Modifier = Modifier, onSaved: () -> Unit = {}) {
    val context = LocalContext.current
    val topTags by vm.topTags.collectAsStateWithLifecycleCompat()
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 4.dp,
    ) {
        Column(Modifier.padding(Spacing.x5)) {
            Text("这张贴纸", style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.height(Spacing.x3))

            Text("地点", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
            val recentProvinces by vm.recentProvinces.collectAsStateWithLifecycleCompat()
            var provincePicker by remember { mutableStateOf(false) }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Spacing.x2)) {
                TextButton(onClick = { provincePicker = true }) {
                    Text(ChinaProvinces.nameOf(vm.provinceId) + " · 改", color = InkGray)
                }
            }
            if (provincePicker) {
                ProvincePickerDialog(
                    currentId = vm.provinceId,
                    recentIds = recentProvinces,
                    onPick = { id -> vm.pickProvince(id); provincePicker = false },
                    onDismiss = { provincePicker = false },
                )
            }

            Text("人物", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.x2)) {
                (topTags.map { it.name } + vm.personTags).distinct().take(6).forEach { name ->
                    FilterChip(
                        selected = name in vm.personTags,
                        onClick = { vm.toggleTag(name) },
                        label = { Text(name) },
                    )
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                BasicTextField(
                    value = vm.customTag,
                    onValueChange = { vm.customTag = it },
                    textStyle = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier
                        .weight(1f)
                        .background(Color(0x11000000), RoundedCornerShape(Radius.sm))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    decorationBox = { inner ->
                        if (vm.customTag.isEmpty()) {
                            Text("新的人…", style = MaterialTheme.typography.bodyMedium, color = CaptionGray)
                        }
                        inner()
                    },
                )
                TextButton(onClick = { vm.addCustomTag() }) { Text("添加") }
            }

            Text("寄语", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
            BasicTextField(
                value = vm.message,
                onValueChange = { if (it.length <= 200) vm.message = it },
                textStyle = MaterialTheme.typography.bodyLarge,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .background(Color(0x11000000), RoundedCornerShape(Radius.sm))
                    .padding(Spacing.x3),
            )

            Spacer(Modifier.height(Spacing.x3))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = { vm.discard() }) { Text("撕掉") }
                Spacer(Modifier.width(Spacing.x2))
                Button(
                    onClick = {
                        vm.save(context)
                        onSaved()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = CtaOrange),
                ) { Text("生成贴纸", color = Color.White) }
            }
        }
    }
}
