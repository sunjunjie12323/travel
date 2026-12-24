package com.guikesong.app.feature.journal

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import coil.imageLoader
import com.guikesong.app.core.media.FrameChanger
import com.guikesong.app.core.media.KeyframeExtractor
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.data.local.Sticker
import com.guikesong.app.ui.theme.CaptionGray
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/** 「换一帧」逐帧预览（§3.2 用户兜底）：左右滑动候选帧，点选即换封面 */
@Composable
fun FramePickerDialog(
    sticker: Sticker,
    onDismiss: () -> Unit,
    onApplied: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val filesDir = remember { ServiceLocator.appContext.filesDir }

    var candidates by remember { mutableStateOf<List<Bitmap>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var applying by remember { mutableStateOf(false) }

    LaunchedEffect(sticker.id) {
        candidates = withContext(Dispatchers.IO) {
            KeyframeExtractor.extractCandidates(File(filesDir, sticker.videoPath).absolutePath)
        }
        loading = false
    }

    AlertDialog(
        onDismissRequest = { if (!applying) onDismiss() },
        title = { Text("换一帧", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column {
                Text("左右滑，点一张当封面", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(160.dp)
                        .padding(top = 10.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    when {
                        loading -> CircularProgressIndicator()
                        candidates.isEmpty() -> Text("抽不到候选帧", color = CaptionGray)
                        else -> LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(candidates) { bmp ->
                                Image(
                                    bitmap = bmp.asImageBitmap(),
                                    contentDescription = null,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .size(width = 120.dp, height = 140.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable(enabled = !applying) {
                                            scope.launch {
                                                applying = true
                                                FrameChanger.apply(context, sticker, bmp)
                                                // 文件覆盖后清 Coil 缓存，迫使各页面重新解码
                                                context.imageLoader.memoryCache?.clear()
                                                withContext(Dispatchers.IO) {
                                                    context.imageLoader.diskCache?.clear()
                                                }
                                                applying = false
                                                onApplied()
                                            }
                                        },
                                )
                            }
                        }
                    }
                }
                if (applying) {
                    Text("正在重贴…", style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { if (!applying) onDismiss() }) { Text("取消") }
        },
    )
}
