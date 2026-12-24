package com.guikesong.app.feature.guizhou

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.guikesong.app.core.geo.GuizhouRegions
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.RegionCount
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.Amber1
import com.guikesong.app.ui.theme.Amber2
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.UnlitGray
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class GuizhouViewModel : ViewModel() {
    val regionCounts: StateFlow<List<RegionCount>> = ServiceLocator.stickerRepo.observeCountsByRegion()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    /** 贵州章节贴纸（分享图素材） */
    val guizhouStickers: StateFlow<List<com.guikesong.app.data.local.Sticker>> =
        ServiceLocator.stickerRepo.observeAllStickers()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    var sharing by mutableStateOf(false)

    /** 生成「我的贵州手账」分享图并调起系统分享 */
    fun share(context: android.content.Context, litRegionNames: List<String>) {
        val stickers = guizhouStickers.value.filter { it.provinceId == "guizhou" }
        if (stickers.size < 3 || sharing) return
        sharing = true
        viewModelScope.launch(kotlinx.coroutines.Dispatchers.IO) {
            val file = com.guikesong.app.core.share.ShareImageGenerator.generate(
                context.applicationContext, stickers, litRegionNames,
            )
            val uri = androidx.core.content.FileProvider.getUriForFile(
                context, "${context.packageName}.fileprovider", file,
            )
            val intent = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(android.content.Intent.EXTRA_STREAM, uri)
                addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(
                android.content.Intent.createChooser(intent, "分享我的手账")
                    .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            sharing = false
        }
    }
}

/** 非遗画风图鉴（§3.2 画风即内容；sampleImage 待画风模型集成后替换为实拍样例） */
private val artStyles = listOf(
    Triple("蜡染", "苗族千年蓝白之技，冰裂纹是蜂蜡龟裂的意外之美", "国家级非遗"),
    Triple("苗绣", "一针一线皆是史，纹样里藏着迁徙的路", "国家级非遗"),
    Triple("剪纸", "一把剪刀一张红纸，剪出人间烟火", "民间技艺"),
    Triple("农民画", "放下锄头拿起画笔，浓彩里是最直的欢喜", "水城/大方"),
    Triple("抽象编辑", "照片在上，抽象记忆面板在下——封面是画，点开是人间", "AI 生成"),
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GuizhouScreen(onBack: () -> Unit) {
    val vm: GuizhouViewModel = viewModel()
    val regionCounts by vm.regionCounts.collectAsStateWithLifecycleCompat()
    val litCount = GuizhouRegions.all.count { code ->
        (regionCounts.firstOrNull { it.regionCode == code.code }?.cnt ?: 0) > 0
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .padding(20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "返回")
            }
            Text("我的贵州", style = MaterialTheme.typography.headlineLarge)
        }
        Spacer(Modifier.height(4.dp))
        Text(
            "9 市州，已点亮 $litCount 个",
            style = MaterialTheme.typography.bodyMedium,
            color = CaptionGray,
        )
        Spacer(Modifier.height(14.dp))

        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            GuizhouRegions.all.forEach { region ->
                val count = regionCounts.firstOrNull { it.regionCode == region.code }?.cnt ?: 0
                val color = when {
                    count <= 0 -> UnlitGray
                    count < 5 -> Amber1
                    count < 15 -> Amber2
                    else -> Amber3
                }
                Surface(shape = RoundedCornerShape(12.dp), color = color) {
                    Column(
                        Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(
                            region.name,
                            style = MaterialTheme.typography.titleMedium,
                            color = if (count > 0) Color(0xFF4A3A1A) else Color(0xFF8A867C),
                        )
                        if (count > 0) {
                            Text("$count", style = MaterialTheme.typography.labelSmall, color = Color(0xFF6A5636))
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(24.dp))
        Text("非遗画风图鉴", style = MaterialTheme.typography.headlineMedium)
        Spacer(Modifier.height(10.dp))

        artStyles.forEach { (name, origin, tag) ->
            Card(
                modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp),
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Row(
                    Modifier.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(name, style = MaterialTheme.typography.titleLarge)
                        Spacer(Modifier.height(2.dp))
                        Text(origin, style = MaterialTheme.typography.bodyMedium, color = CaptionGray)
                    }
                    Text(tag, style = MaterialTheme.typography.labelSmall)
                }
            }
        }

        Spacer(Modifier.height(20.dp))

        // 「我的贵州手账」分享图：攒够 3 张开放
        val context = androidx.compose.ui.platform.LocalContext.current
        val litNames = GuizhouRegions.all
            .filter { r -> (regionCounts.firstOrNull { it.regionCode == r.code }?.cnt ?: 0) > 0 }
            .map { it.name }
        val enough = vm.guizhouStickers.collectAsStateWithLifecycleCompat().value
            .count { it.provinceId == "guizhou" } >= 3
        androidx.compose.material3.Button(
            onClick = { vm.share(context, litNames) },
            enabled = enough && !vm.sharing,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (vm.sharing) "正在生成…" else "生成「我的贵州手账」分享图")
        }
        if (!enough) {
            Text(
                "贴纸攒够 3 张后开放",
                style = MaterialTheme.typography.bodySmall,
                color = CaptionGray,
            )
        }
    }
}
