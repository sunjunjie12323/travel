package com.guikesong.app.feature.profile

import androidx.compose.foundation.clickable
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
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.guikesong.app.core.geo.GuizhouRegions
import com.guikesong.app.core.geo.PoiRepository
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.Amber1
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.UnlitGray
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn

class ChallengeViewModel : ViewModel() {
    val stickers: StateFlow<List<Sticker>> = ServiceLocator.stickerRepo.observeAllStickers()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
}

/** 挑战项状态：去过(次数) / 未解锁 */
private data class ChallengeItem(
    val poi: PoiRepository.Poi,
    val visits: Int,
)

/**
 * 旅行攻略 → 挑战地图（§3.0-7）：
 * 选城市，生成景点/美食路线挑战卡；
 * 手账里去过的点亮并标「去过/吃过 x 次」。
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChallengeScreen(onBack: () -> Unit) {
    val vm: ChallengeViewModel = viewModel()
    val stickers by vm.stickers.collectAsStateWithLifecycleCompat()
    val context = LocalContext.current
    val pois = remember { PoiRepository.load(context) }

    var region by remember { mutableStateOf("qiandongnan") }
    val regions = remember(pois) { pois.mapNotNull { it.regionCode }.distinct() }

    val items = remember(pois, region, stickers) {
        pois.filter { it.regionCode == region }.map { poi ->
            // 命中次数：直接命中 poiId，或同市州贴纸粗算
            val direct = stickers.count { it.poiId == poi.id }
            val regional = stickers.count { it.regionCode == poi.regionCode }
            ChallengeItem(poi, if (direct > 0) direct else regional)
        }
    }
    val done = items.count { it.visits > 0 }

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
            Column {
                Text("挑战地图", style = MaterialTheme.typography.headlineLarge)
                Text(
                    "${GuizhouRegions.nameOf(region)} · 完成 $done/${items.size}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = CaptionGray,
                )
            }
        }
        Spacer(Modifier.height(10.dp))

        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            regions.forEach { r ->
                FilterChip(
                    selected = region == r,
                    onClick = { region = r },
                    label = { Text(GuizhouRegions.nameOf(r)) },
                )
            }
        }
        Spacer(Modifier.height(14.dp))

        // 景点路线 / 美食路线分组
        listOf("景区" to "景点路线", "美食" to "美食路线").forEach { (type, title) ->
            val group = items.filter {
                if (type == "美食") it.poi.type == "美食" else it.poi.type != "美食"
            }
            if (group.isNotEmpty()) {
                Text(title, style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(6.dp))
                group.forEach { item -> ChallengeCard(item) }
                Spacer(Modifier.height(10.dp))
            }
        }
    }
}

@Composable
private fun ChallengeCard(item: ChallengeItem) {
    val unlocked = item.visits > 0
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 5.dp),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (unlocked) Amber1.copy(alpha = 0.5f) else UnlitGray.copy(alpha = 0.35f),
        ),
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(item.poi.name, style = MaterialTheme.typography.titleMedium)
                if (item.poi.oneLiner.isNotBlank()) {
                    Text(
                        item.poi.oneLiner,
                        style = MaterialTheme.typography.bodySmall,
                        color = CaptionGray,
                        maxLines = 2,
                    )
                }
            }
            if (unlocked) {
                Text(
                    if (item.poi.type == "美食") "吃过 ${item.visits} 次" else "去过 ${item.visits} 次",
                    style = MaterialTheme.typography.titleMedium,
                    color = Amber3,
                )
            } else {
                Text("未解锁", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
            }
        }
    }
}
