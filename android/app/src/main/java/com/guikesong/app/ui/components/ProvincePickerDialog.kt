package com.guikesong.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.guikesong.app.core.geo.ChinaProvinces
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.Radius
import com.guikesong.app.ui.theme.Spacing
import com.guikesong.app.ui.theme.InkGray
import com.guikesong.app.ui.theme.PaperCard

/**
 * 省份选择器（§3.3）：完整 **34 个省级行政区**（含台湾省、香港、澳门，不可缺省），
 * 最近用过的 3 个置顶。无定位权限时也能手改，不阻断拍摄。
 * 选中即回写该张贴纸的 provinceId（由调用方写入 CameraViewModel.provinceId）。
 */
@Composable
fun ProvincePickerDialog(
    currentId: String,
    recentIds: List<String>,
    onPick: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            Modifier
                .fillMaxWidth(0.92f)
                .background(PaperCard, RoundedCornerShape(Radius.lg))
                .padding(Spacing.x5),
        ) {
            Text("选个省份", style = MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(Spacing.x1))
            Text(
                "34 个省级行政区 · 最近用过的置顶",
                style = MaterialTheme.typography.bodySmall,
                color = CaptionGray,
            )
            Spacer(Modifier.height(Spacing.x3))

            LazyColumn(Modifier.heightIn(max = 460.dp)) {
                val recents = recentIds.mapNotNull { id -> ChinaProvinces.all.firstOrNull { it.id == id } }
                if (recents.isNotEmpty()) {
                    item {
                        SectionLabel("最近")
                        ProvinceRows(recents, currentId, onPick)
                        Spacer(Modifier.height(Spacing.x2))
                    }
                }
                item {
                    SectionLabel("全部省份")
                    ProvinceRows(
                        ChinaProvinces.all.filter { p -> recents.none { it.id == p.id } },
                        currentId,
                        onPick,
                    )
                }
            }

            Spacer(Modifier.height(Spacing.x2))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onDismiss) { Text("取消") }
            }
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
}

/** 一行 4 个，34 个省排成 9 行（不用 FlowRow，避免实验性 API） */
@Composable
private fun ProvinceRows(
    provinces: List<ChinaProvinces.Info>,
    currentId: String,
    onPick: (String) -> Unit,
) {
    provinces.chunked(4).forEach { row ->
        Row(Modifier.fillMaxWidth().padding(vertical = Spacing.x1)) {
            row.forEach { info ->
                val selected = info.id == currentId
                Box(
                    Modifier
                        .weight(1f)
                        .padding(horizontal = Spacing.x1)
                        .background(
                            if (selected) Amber3.copy(alpha = 0.16f) else Color(0x0A000000),
                            RoundedCornerShape(Radius.md),
                        )
                        .clickable { onPick(info.id) }
                        .padding(vertical = Spacing.x2),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        info.name,
                        style = MaterialTheme.typography.titleMedium,
                        color = if (selected) Amber3 else InkGray,
                        textAlign = TextAlign.Center,
                    )
                }
            }
            // 补齐空位，避免最后一行拉伸
            repeat(4 - row.size) {
                Spacer(Modifier.weight(1f))
            }
        }
    }
}