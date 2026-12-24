package com.guikesong.app.feature.onboarding

import androidx.compose.foundation.ExperimentalFoundationApi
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
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.CorkBrown
import com.guikesong.app.ui.theme.PaperWhite
import kotlinx.coroutines.launch

private val CtaOrange = Color(0xFFE8724A)

private data class Page(
    val image: String,
    val title: String,
    val body: String,
)

/** 三页引导（设计稿 1/3、2/3、3/3） */
private val pages = listOf(
    Page(
        "file:///android_asset/draft/ob1.png",
        "拍下每一段旅途",
        "美食、风景、饮品和同行的人\n都能被记录成 3 秒 Live",
    ),
    Page(
        "file:///android_asset/draft/ob2.png",
        "让 AI 把照片变成贴纸",
        "选择喜欢的画风\n拍摄后会在后台自动生成",
    ),
    Page(
        "file:///android_asset/draft/ob3.png",
        "把回忆贴进自己的绘本",
        "按国家、省份和城市整理\n随时翻页、写字、收藏和回看",
    ),
)

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun OnboardingScreen(onDone: () -> Unit) {
    val pagerState = rememberPagerState(pageCount = { pages.size })
    val scope = rememberCoroutineScope()

    fun finish() {
        scope.launch {
            ServiceLocator.settingsRepo.setOnboarded()
            onDone()
        }
    }

    Box(Modifier.fillMaxSize().background(PaperWhite)) {
        Column(Modifier.fillMaxSize()) {
            // 跳过
            Row(Modifier.fillMaxWidth().padding(18.dp), horizontalArrangement = Arrangement.End) {
                Text(
                    "跳过",
                    style = MaterialTheme.typography.titleMedium,
                    color = CaptionGray,
                    modifier = Modifier.clickable { finish() },
                )
            }

            HorizontalPager(state = pagerState, modifier = Modifier.weight(1f)) { index ->
                val page = pages[index]
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxSize(),
                ) {
                    AsyncImage(
                        model = page.image,
                        contentDescription = null,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp)),
                    )
                    Spacer(Modifier.height(18.dp))
                    Text(page.title, style = MaterialTheme.typography.headlineLarge)
                    Spacer(Modifier.height(10.dp))
                    Text(
                        page.body,
                        style = MaterialTheme.typography.titleMedium,
                        color = CaptionGray,
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    )
                    Spacer(Modifier.height(20.dp))
                }
            }

            // 页点
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
            ) {
                repeat(pages.size) { i ->
                    Box(
                        Modifier
                            .padding(4.dp)
                            .size(if (pagerState.currentPage == i) 10.dp else 7.dp)
                            .background(
                                if (pagerState.currentPage == i) CtaOrange else CorkBrown.copy(alpha = 0.4f),
                                CircleShape,
                            ),
                    )
                }
            }
            Spacer(Modifier.height(18.dp))

            Button(
                onClick = {
                    if (pagerState.currentPage < pages.lastIndex) {
                        scope.launch { pagerState.animateScrollToPage(pagerState.currentPage + 1) }
                    } else {
                        finish()
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 28.dp)
                    .height(54.dp),
                colors = ButtonDefaults.buttonColors(containerColor = CtaOrange),
                shape = RoundedCornerShape(27.dp),
            ) {
                Text(
                    if (pagerState.currentPage < pages.lastIndex) "下一步" else "开始使用",
                    style = MaterialTheme.typography.titleLarge,
                    color = Color.White,
                )
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}
