package com.guikesong.app.feature.settings

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.feature.journal.collectAsStateWithLifecycleCompat
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.CorkBrown
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class SettingsViewModel : ViewModel() {
    private val settings = ServiceLocator.settingsRepo
    val globalMute: StateFlow<Boolean> = settings.globalMute
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), false)
    val lockRotation: StateFlow<Boolean> = settings.lockRotation
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), false)

    /** 存储占用（清理回收站后要能立刻刷新，故放在 VM 而不是页面局部状态） */
    var storageText by mutableStateOf("统计中…")
        private set
    var purgeStatus by mutableStateOf<String?>(null)
        private set
    var backupStatus by mutableStateOf<String?>(null)
        private set

    init {
        refreshStorage()
    }

    /** 设置页存储管理：统计 filesDir/stickers 实际占用（§6.2 存储预算） */
    fun refreshStorage() = viewModelScope.launch {
        val bytes = withContext(Dispatchers.IO) { ServiceLocator.stickerRepo.usedStorageBytes() }
        storageText = if (bytes > 1024 * 1024) {
            "%.1f MB".format(bytes / 1024f / 1024f)
        } else {
            "${bytes / 1024} KB"
        }
    }

    fun setGlobalMute(v: Boolean) = viewModelScope.launch { settings.setGlobalMute(v) }

    /** 旋转锁定真实生效：书页 / 首页 / 展示柜渲染倾角统一由它控制（见 PageBitmapRenderer） */
    fun setLockRotation(v: Boolean) = viewModelScope.launch { settings.setLockRotation(v) }

    /** 存储管理：清掉 30 天前回收站里的记录与文件（§6.2 清理残留） */
    fun purgeTrash() = viewModelScope.launch {
        ServiceLocator.stickerRepo.purgeExpiredTrash()
        refreshStorage()
        purgeStatus = "已清理 30 天前的回收站内容"
    }

    fun exportBackup(uri: android.net.Uri) = viewModelScope.launch {
        backupStatus = if (com.guikesong.app.core.backup.BackupManager.export(
                ServiceLocator.appContext, ServiceLocator.db, uri
            )
        ) "备份已导出" else "导出失败"
    }

    fun importBackup(uri: android.net.Uri) = viewModelScope.launch {
        backupStatus = if (com.guikesong.app.core.backup.BackupManager.import(
                ServiceLocator.appContext, ServiceLocator.db, uri
            )
        ) "已恢复（排版与标签一并还原）" else "恢复失败，文件无效"
    }
}

@Composable
fun SettingsScreen(onBack: () -> Unit, onOpenPrivacy: () -> Unit = {}) {
    val vm: SettingsViewModel = viewModel()
    val globalMute by vm.globalMute.collectAsStateWithLifecycleCompat()
    val lockRotation by vm.lockRotation.collectAsStateWithLifecycleCompat()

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
            Text("设置", style = MaterialTheme.typography.headlineLarge)
        }
        Spacer(Modifier.height(12.dp))

        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                SettingSwitch("全局静音", "悬浮卡播放 Live 时不发声", globalMute, vm::setGlobalMute)
                HorizontalDivider()
                SettingSwitch("旋转锁定", "贴纸倾角固定 0°，不再随机 ±3°", lockRotation, vm::setLockRotation)
                HorizontalDivider()
                SettingRow("隐私与公开范围", "三层开关、仅自己可见") { onOpenPrivacy() }
            }
        }

        Spacer(Modifier.height(16.dp))
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
            Column(Modifier.padding(16.dp)) {
                Text("存储管理", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(6.dp))
                Text("贴纸占用：${vm.storageText}", style = MaterialTheme.typography.bodyMedium)
                Spacer(Modifier.height(4.dp))
                Text(
                    "回收站保留 30 天，过期自动清理",
                    style = MaterialTheme.typography.bodySmall,
                    color = CaptionGray,
                )
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = { vm.purgeTrash() }) { Text("清理回收站") }
                vm.purgeStatus?.let {
                    Spacer(Modifier.height(6.dp))
                    Text(it, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
            Column(Modifier.padding(16.dp)) {
                Text("备份与换机", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(6.dp))
                Text(
                    "zip 包含全部贴纸文件与手账数据（排版、标签、寄语）",
                    style = MaterialTheme.typography.bodySmall,
                    color = CaptionGray,
                )
                Spacer(Modifier.height(8.dp))
                Row {
                    val exportLauncher = rememberLauncherForActivityResult(
                        ActivityResultContracts.CreateDocument("application/zip")
                    ) { uri -> uri?.let { vm.exportBackup(it) } }
                    val importLauncher = rememberLauncherForActivityResult(
                        ActivityResultContracts.OpenDocument()
                    ) { uri -> uri?.let { vm.importBackup(it) } }
                    OutlinedButton(
                        onClick = { exportLauncher.launch("travel-picturebook_backup.zip") },
                    ) { Text("导出备份") }
                    Spacer(Modifier.padding(horizontal = 6.dp))
                    OutlinedButton(
                        onClick = { importLauncher.launch(arrayOf("application/zip")) },
                    ) { Text("恢复备份") }
                }
                vm.backupStatus?.let {
                    Spacer(Modifier.height(6.dp))
                    Text(it, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
            Column(Modifier.padding(16.dp)) {
                Text("关于", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(6.dp))
                Text("旅行绘本 · Live 贴纸手账 v2.0", style = MaterialTheme.typography.bodyMedium)
                Text(
                    "封面是画，点开是人间",
                    style = MaterialTheme.typography.bodySmall,
                    color = CaptionGray,
                )
            }
        }
    }
}

@Composable
private fun SettingSwitch(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun SettingRow(title: String, subtitle: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
        }
        Icon(
            Icons.AutoMirrored.Outlined.KeyboardArrowRight,
            contentDescription = null,
            tint = CorkBrown,
        )
    }
}