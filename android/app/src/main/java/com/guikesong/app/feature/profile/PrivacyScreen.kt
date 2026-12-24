package com.guikesong.app.feature.profile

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.AccentGreen
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.PaperCard
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class PrivacyViewModel : ViewModel() {
    val level: StateFlow<String> = ServiceLocator.settingsRepo.privacyLevel
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), "private")

    fun setLevel(v: String) = viewModelScope.launch { ServiceLocator.settingsRepo.setPrivacyLevel(v) }
}

private val levels = listOf(
    Triple("private", "完全私密", "只有自己"),
    Triple("friends", "仅好友", "好友可以翻阅公开章节"),
    Triple("public", "公开到广场", "所有人可看到公开章节"),
)

/** 谁可以看我的绘本（设计稿 draft_14） */
@Composable
fun PrivacyScreen(onBack: () -> Unit) {
    val vm: PrivacyViewModel = viewModel()
    val level by vm.level.collectAsStateWithLifecycleCompat()
    var saved by remember { mutableStateOf(false) }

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
            Text("谁可以看我的绘本", style = MaterialTheme.typography.headlineMedium)
        }
        Spacer(Modifier.height(14.dp))

        // 三档卡片
        levels.chunked(2).forEach { rowLevels ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(vertical = 5.dp)) {
                rowLevels.forEach { (key, title, subtitle) ->
                    val selected = level == key
                    Card(
                        modifier = Modifier
                            .weight(1f)
                            .border(
                                if (selected) 2.dp else 0.dp,
                                if (selected) AccentGreen else Color.Transparent,
                                RoundedCornerShape(16.dp),
                            )
                            .clickable { vm.setLevel(key); saved = false },
                        shape = RoundedCornerShape(16.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = if (selected) AccentGreen.copy(alpha = 0.12f) else PaperCard,
                        ),
                    ) {
                        Column(Modifier.padding(14.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                if (selected) Text("✓", color = AccentGreen, style = MaterialTheme.typography.titleMedium)
                            }
                            Text("（$subtitle）", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                            Spacer(Modifier.height(8.dp))
                            AsyncImage(
                                model = "file:///android_asset/draft/mascot_read.png",
                                contentDescription = null,
                                contentScale = ContentScale.Fit,
                                modifier = Modifier.size(56.dp).clip(RoundedCornerShape(8.dp)),
                            )
                        }
                    }
                }
                if (rowLevels.size == 1) Spacer(Modifier.weight(1f))
            }
        }

        Spacer(Modifier.height(16.dp))
        Text("章节单独设置", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(8.dp))
        Card(colors = CardDefaults.cardColors(containerColor = PaperCard)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    "标记为「仅自己可见」的贴纸永不上传",
                    style = MaterialTheme.typography.bodySmall,
                    color = CaptionGray,
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    "单张贴纸的可见范围在悬浮卡「···」里设置（后续版本）",
                    style = MaterialTheme.typography.bodySmall,
                    color = CaptionGray,
                )
            }
        }

        Spacer(Modifier.height(20.dp))
        Button(
            onClick = {
                saved = true
                onBack()
            },
            modifier = Modifier.fillMaxWidth().height(50.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF7FB3E8)),
            shape = RoundedCornerShape(25.dp),
        ) { Text("保存设置", color = Color.White) }
    }
}
