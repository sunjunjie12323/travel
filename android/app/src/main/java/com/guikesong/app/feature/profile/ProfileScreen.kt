package com.guikesong.app.feature.profile

import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.ProvinceCount
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.AccentGreen
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.CorkBrown
import com.guikesong.app.ui.theme.InkGray
import com.guikesong.app.ui.theme.PaperCard
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn

class ProfileViewModel : ViewModel() {
    val favorites: StateFlow<List<Sticker>> = ServiceLocator.stickerRepo.observeFavorites()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val counts: StateFlow<List<ProvinceCount>> = ServiceLocator.stickerRepo.observeCountsByProvince()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val desk: StateFlow<List<Sticker>> = ServiceLocator.stickerRepo.observeDesk()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val profileName: StateFlow<String> = ServiceLocator.settingsRepo.profileName
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), "")
    val profileBio: StateFlow<String> = ServiceLocator.settingsRepo.profileBio
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), "")
}

/** 我的（设计稿 draft_16）：头像名片 + 统计 + 收藏柜/旅行地图卡 + 功能列表 */
@Composable
fun ProfileScreen(
    onOpenShowcase: () -> Unit,
    onOpenMap: () -> Unit,
    onOpenChallenge: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenPrivacy: () -> Unit,
    onOpenSquare: () -> Unit,
    onOpenBook: () -> Unit,
) {
    val vm: ProfileViewModel = viewModel()
    val favorites by vm.favorites.collectAsStateWithLifecycleCompat()
    val counts by vm.counts.collectAsStateWithLifecycleCompat()
    val desk by vm.desk.collectAsStateWithLifecycleCompat()
    val name by vm.profileName.collectAsStateWithLifecycleCompat()
    val bio by vm.profileBio.collectAsStateWithLifecycleCompat()

    val litProvinces = counts.count { it.cnt > 0 }
    val totalStickers = counts.sumOf { it.cnt }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .padding(20.dp),
    ) {
        // 名片头
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier
                    .size(64.dp)
                    .clip(CircleShape)
                    .background(CorkBrown.copy(alpha = 0.4f)),
                contentAlignment = Alignment.Center,
            ) {
                AsyncImage(
                    model = "file:///android_asset/draft/mascot_cam.png",
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.size(56.dp),
                )
            }
            Column(Modifier.weight(1f).padding(start = 12.dp)) {
                Text(
                    if (name.isBlank()) "小禾" else name,
                    style = MaterialTheme.typography.headlineMedium,
                )
                Text(
                    if (bio.isBlank()) "记录路上的风和味道" else bio,
                    style = MaterialTheme.typography.bodyMedium,
                    color = CaptionGray,
                )
            }
            IconButton(onClick = onOpenSettings) {
                Icon(Icons.Outlined.Settings, contentDescription = "设置")
            }
        }
        Spacer(Modifier.height(16.dp))

        // 统计行
        Card(colors = CardDefaults.cardColors(containerColor = PaperCard)) {
            Row(Modifier.fillMaxWidth().padding(vertical = 14.dp)) {
                StatItem("$litProvinces", "个省份", AccentGreen, Modifier.weight(1f))
                StatItem("$totalStickers", "段 Live", CtaOrange, Modifier.weight(1f))
                StatItem("${favorites.size}", "张收藏", Amber3, Modifier.weight(1f))
            }
        }
        Spacer(Modifier.height(14.dp))

        // 收藏柜 + 旅行地图（真图卡片）
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Card(
                modifier = Modifier.weight(1f).clickable(onClick = onOpenShowcase),
                colors = CardDefaults.cardColors(containerColor = PaperCard),
            ) {
                Column {
                    AsyncImage(
                        model = "file:///android_asset/draft/profile_shelf.png",
                        contentDescription = "我的收藏柜",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp)),
                    )
                    Text(
                        "${favorites.size} 张贴纸",
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.padding(10.dp),
                    )
                }
            }
            Card(
                modifier = Modifier.weight(1f).clickable(onClick = onOpenMap),
                colors = CardDefaults.cardColors(containerColor = PaperCard),
            ) {
                Column {
                    AsyncImage(
                        model = "file:///android_asset/draft/profile_map.png",
                        contentDescription = "旅行地图",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp)),
                    )
                    Text(
                        "已点亮 $litProvinces 个省份",
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.padding(10.dp),
                    )
                }
            }
        }
        Spacer(Modifier.height(14.dp))

        // 功能列表
        Card(colors = CardDefaults.cardColors(containerColor = PaperCard)) {
            Column {
                ListRow("👥", "我的好友", "", onOpenSquare)
                ListRow("🌍", "公开范围", "", onOpenPrivacy)
                ListRow("🧩", "待整理贴纸", if (desk.isNotEmpty()) "${desk.size} 张" else "", onOpenBook)
                ListRow("🧭", "旅行攻略", "挑战地图", onOpenChallenge)
                ListRow("💾", "存储与备份", "", onOpenSettings, showDivider = false)
            }
        }
    }
}

private val CtaOrange = Color(0xFFE8724A)

@Composable
private fun StatItem(value: String, label: String, color: Color, modifier: Modifier = Modifier) {
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.headlineLarge.copy(fontSize = 30.sp), color = color)
        Text(label, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
    }
}

@Composable
private fun ListRow(icon: String, title: String, trailing: String, onClick: () -> Unit, showDivider: Boolean = true) {
    Column {
        Row(
            Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(icon, fontSize = 20.sp)
            Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f).padding(start = 12.dp))
            if (trailing.isNotEmpty()) {
                Text(trailing, style = MaterialTheme.typography.bodyMedium, color = Amber3)
            }
            Icon(
                Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = null,
                tint = CorkBrown,
            )
        }
        if (showDivider) {
            androidx.compose.material3.HorizontalDivider(
                modifier = Modifier.padding(horizontal = 16.dp),
                color = Color(0x10000000),
            )
        }
    }
}
