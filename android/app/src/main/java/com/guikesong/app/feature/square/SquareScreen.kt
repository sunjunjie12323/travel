package com.guikesong.app.feature.square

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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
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
import com.guikesong.app.ui.theme.CorkBrown
import com.guikesong.app.ui.theme.InkGray
import com.guikesong.app.ui.theme.PaperCard
import com.guikesong.app.ui.theme.Radius
import com.guikesong.app.ui.theme.Spacing
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

private val CtaOrange = Color(0xFFE8724A)
private val ButtonBlue = Color(0xFF7FB3E8)

class SquareViewModel : ViewModel() {
    private val settings = ServiceLocator.settingsRepo
    val profileName: StateFlow<String> = settings.profileName
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), "")
    val profileBio: StateFlow<String> = settings.profileBio
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), "")
    val journalPublic: StateFlow<Boolean> = settings.journalPublic
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), false)

    fun setProfile(name: String, bio: String) = viewModelScope.launch { settings.setProfile(name, bio) }
    fun setPublic(v: Boolean) = viewModelScope.launch { settings.setJournalPublic(v) }
}

private data class Friend(
    val name: String,
    val bio: String,
    val bookCover: String,
    val chapters: Int,
    val stickers: Int,
    val thumbs: List<String>,
    val commonPlaces: String,
)

/** 设计稿广场（社交后端 v1.1 前的本地预览，形象与布局严格按 draft_07/04） */
private fun sampleFriends() = mutableListOf(
    Friend("阿禾", "喜欢山路和夜晚的灯", "file:///android_asset/draft/sq_book1.png", 4, 27,
        listOf("styles/style_4.png", "styles/style_1.png", "styles/style_3.png"), "贵州 · 四川"),
    Friend("老周", "川西自驾爱好者", "file:///android_asset/draft/sq_book2.png", 6, 53,
        listOf("styles/style_1.png", "styles/style_5.png", "styles/style_2.png"), "四川 · 云南"),
    Friend("Momo", "收集全世界的菜市场", "file:///android_asset/draft/sq_book1.png", 3, 19,
        listOf("styles/style_3.png", "styles/style_2.png", "styles/style_4.png"), "贵州"),
)

@Composable
fun SquareScreen() {
    val vm: SquareViewModel = viewModel()
    val name by vm.profileName.collectAsStateWithLifecycleCompat()
    val bio by vm.profileBio.collectAsStateWithLifecycleCompat()
    val isPublic by vm.journalPublic.collectAsStateWithLifecycleCompat()

    var tab by remember { mutableIntStateOf(0) }
    var requestFriend by remember { mutableStateOf<Friend?>(null) }
    val friends = remember { sampleFriends() }
    val friendSet = remember { mutableStateListOf<String>() }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .padding(Spacing.x5),
    ) {
        Text("旅行广场", style = MaterialTheme.typography.headlineLarge)
        Text("翻翻大家愿意公开的旅行本子", style = MaterialTheme.typography.bodyMedium, color = CaptionGray)
        Spacer(Modifier.height(Spacing.x3))

        Surface(shape = RoundedCornerShape(Radius.lg), color = PaperCard, shadowElevation = 1.dp, modifier = Modifier.fillMaxWidth()) {
            Text("🔍  搜索旅行本子", style = MaterialTheme.typography.bodyMedium, color = CaptionGray, modifier = Modifier.padding(Spacing.x4))
        }
        Spacer(Modifier.height(Spacing.x3))

        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.x5)) {
            listOf("推荐", "最新", "好友").forEachIndexed { i, label ->
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        label,
                        style = MaterialTheme.typography.titleLarge,
                        color = if (tab == i) InkGray else CaptionGray,
                        modifier = Modifier.clickable { tab = i },
                    )
                    if (tab == i) Box(Modifier.width(22.dp).height(3.dp).background(Amber3, RoundedCornerShape(Radius.sm)))
                }
            }
        }
        Spacer(Modifier.height(Spacing.x3))

        friends.filter { tab != 2 || it.name in friendSet }.forEach { friend ->
            FriendBookCard(
                friend = friend,
                added = friend.name in friendSet,
                onAddFriend = { requestFriend = friend },
            )
        }

        Spacer(Modifier.height(Spacing.x4))
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
            Column(Modifier.padding(Spacing.x4)) {
                Text("我的名片", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(Spacing.x2))
                var editName by remember(name) { mutableStateOf(name) }
                var editBio by remember(bio) { mutableStateOf(bio) }
                BasicTextField(
                    value = editName,
                    onValueChange = { editName = it; vm.setProfile(it, editBio) },
                    textStyle = MaterialTheme.typography.titleMedium,
                    decorationBox = { inner ->
                        if (editName.isEmpty()) Text("你的名字…", color = CaptionGray)
                        inner()
                    },
                )
                Spacer(Modifier.height(Spacing.x1))
                BasicTextField(
                    value = editBio,
                    onValueChange = { editBio = it; vm.setProfile(editName, it) },
                    textStyle = MaterialTheme.typography.bodyMedium,
                    decorationBox = { inner ->
                        if (editBio.isEmpty()) Text("一句话介绍自己…", color = CaptionGray)
                        inner()
                    },
                )
                Spacer(Modifier.height(Spacing.x2))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("公开我的手账", style = MaterialTheme.typography.titleMedium)
                        Text(
                            if (isPublic) "好友可以翻看你的本子" else "本子锁着，只有你能看",
                            style = MaterialTheme.typography.bodySmall,
                            color = CaptionGray,
                        )
                    }
                    Switch(checked = isPublic, onCheckedChange = { vm.setPublic(it) })
                }
            }
        }
        Spacer(Modifier.height(Spacing.x3))
        Text(
            "加好友与互访在服务后端接入后开放（v1.1），当前为本地预览",
            style = MaterialTheme.typography.bodySmall,
            color = CaptionGray,
        )
    }

    // 好友申请（draft_04）
    requestFriend?.let { friend ->
        FriendRequestDialog(
            friend = friend,
            onSend = {
                friendSet.add(friend.name)
                requestFriend = null
            },
            onCancel = { requestFriend = null },
        )
    }
}

@Composable
private fun FriendBookCard(friend: Friend, added: Boolean, onAddFriend: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth().padding(vertical = Spacing.x2),
        shape = RoundedCornerShape(Radius.lg),
        colors = CardDefaults.cardColors(containerColor = PaperCard),
        elevation = CardDefaults.cardElevation(2.dp),
    ) {
        Column(Modifier.padding(Spacing.x4)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(CorkBrown.copy(alpha = 0.4f)),
                    contentAlignment = Alignment.Center,
                ) {
                    AsyncImage(
                        model = "file:///android_asset/draft/mascot_cam.png",
                        contentDescription = null,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.size(38.dp),
                    )
                }
                Column(Modifier.weight(1f).padding(start = Spacing.x3)) {
                    Text(friend.name, style = MaterialTheme.typography.titleLarge)
                    Text(friend.bio, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                }
                Surface(shape = RoundedCornerShape(Radius.md), color = AccentGreen.copy(alpha = 0.15f)) {
                    Text(
                        "展示柜公开",
                        style = MaterialTheme.typography.labelSmall,
                        color = AccentGreen,
                        modifier = Modifier.padding(horizontal = Spacing.x2, vertical = Spacing.x1),
                    )
                }
            }
            Spacer(Modifier.height(Spacing.x3))

            Row {
                AsyncImage(
                    model = friend.bookCover,
                    contentDescription = "账本",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .width(110.dp)
                        .height(140.dp)
                        .clip(RoundedCornerShape(Radius.md)),
                )
                Spacer(Modifier.width(Spacing.x3))
                Column {
                    friend.thumbs.take(3).forEachIndexed { i, thumb ->
                        Box(
                            Modifier
                                .padding(vertical = Spacing.x1)
                                .size(40.dp)
                                .rotate(((i * 7) - 7).toFloat())
                                .shadow(2.dp, RoundedCornerShape(Radius.sm))
                                .background(Color.White, RoundedCornerShape(Radius.sm))
                                .padding(3.dp),
                        ) {
                            AsyncImage(
                                model = "file:///android_asset/$thumb",
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(Spacing.x3))

            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.x3)) {
                Button(
                    onClick = { },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
                    shape = RoundedCornerShape(Radius.lg),
                ) { Text("翻翻${if (friend.name.endsWith("她")) "" else "TA"}的本子", color = Color.White) }
                OutlinedButton(
                    onClick = onAddFriend,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(Radius.lg),
                    enabled = !added,
                ) { Text(if (added) "已是好友" else "加好友") }
            }
        }
    }
}

/** 好友申请弹窗（draft_04） */
@Composable
private fun FriendRequestDialog(friend: Friend, onSend: () -> Unit, onCancel: () -> Unit) {
    var greeting by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onCancel,
        title = { Text("申请添加${friend.name}为好友", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier.size(52.dp).clip(CircleShape).background(CorkBrown.copy(alpha = 0.4f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        AsyncImage(
                            model = "file:///android_asset/draft/mascot_cam.png",
                            contentDescription = null,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.size(44.dp),
                        )
                    }
                    Column(Modifier.padding(start = Spacing.x3)) {
                        Text(friend.name, style = MaterialTheme.typography.titleLarge)
                        Text(friend.bio, style = MaterialTheme.typography.bodySmall, color = CaptionGray)
                    }
                }
                Spacer(Modifier.height(Spacing.x2))
                Surface(shape = RoundedCornerShape(Radius.md), color = Amber3.copy(alpha = 0.12f)) {
                    Text(
                        "共同去过：${friend.commonPlaces}",
                        style = MaterialTheme.typography.bodySmall,
                        color = InkGray,
                        modifier = Modifier.padding(horizontal = Spacing.x3, vertical = Spacing.x2),
                    )
                }
                Spacer(Modifier.height(Spacing.x3))
                Text("展示柜（${friend.stickers}）", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(Spacing.x2))
                Row(horizontalArrangement = Arrangement.spacedBy(Spacing.x2)) {
                    friend.thumbs.forEach { thumb ->
                        Box(
                            Modifier
                                .size(52.dp)
                                .shadow(2.dp, RoundedCornerShape(Radius.sm))
                                .background(Color.White, RoundedCornerShape(Radius.sm))
                                .padding(3.dp),
                        ) {
                            AsyncImage(
                                model = "file:///android_asset/$thumb",
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    }
                }
                Spacer(Modifier.height(Spacing.x3))
                BasicTextField(
                    value = greeting,
                    onValueChange = { greeting = it },
                    textStyle = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(64.dp)
                        .background(Color(0x0A000000), RoundedCornerShape(Radius.md))
                        .padding(Spacing.x3),
                    decorationBox = { inner ->
                        if (greeting.isEmpty()) Text("写一句打招呼的话…", color = CaptionGray)
                        inner()
                    },
                )
                Spacer(Modifier.height(Spacing.x1))
                Text(
                    "成为好友后，双方可以访问各自公开的绘本",
                    style = MaterialTheme.typography.bodySmall,
                    color = CaptionGray,
                )
            }
        },
        confirmButton = {
            Button(
                onClick = onSend,
                colors = ButtonDefaults.buttonColors(containerColor = ButtonBlue),
            ) { Text("发送申请", color = Color.White) }
        },
        dismissButton = { TextButton(onClick = onCancel) { Text("取消") } },
    )
}
