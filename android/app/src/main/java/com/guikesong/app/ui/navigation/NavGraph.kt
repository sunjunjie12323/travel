package com.guikesong.app.ui.navigation

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoStories
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.guikesong.app.data.ServiceLocator
import com.guikesong.app.feature.camera.CameraScreen
import com.guikesong.app.feature.camera.GeneratingScreen
import com.guikesong.app.feature.guizhou.GuizhouScreen
import com.guikesong.app.feature.home.DeskScreen
import com.guikesong.app.feature.journal.ChapterScreen
import com.guikesong.app.feature.map.MapScreen
import com.guikesong.app.feature.onboarding.OnboardingScreen
import com.guikesong.app.feature.profile.ChallengeScreen
import com.guikesong.app.feature.profile.PrivacyScreen
import com.guikesong.app.feature.profile.ProfileScreen
import com.guikesong.app.feature.settings.SettingsScreen
import com.guikesong.app.feature.showcase.ShowcaseScreen
import com.guikesong.app.feature.square.SquareScreen
import com.guikesong.app.ui.theme.Amber3
import com.guikesong.app.ui.theme.CaptionGray
import com.guikesong.app.ui.theme.CorkBrown
import com.guikesong.app.ui.theme.PaperWhite

object Routes {
    const val ONBOARDING = "onboarding"
    const val HOME = "home"
    const val CAMERA = "camera"
    const val GENERATING = "generating"
    const val SQUARE = "square"
    const val PROFILE = "profile"
    const val SHOWCASE = "showcase"
    const val MAP = "map"
    const val GUIZHOU = "guizhou"
    const val CHALLENGE = "challenge"
    const val PRIVACY = "privacy"
    const val SETTINGS = "settings"
    const val CHAPTER = "chapter/{provinceId}"

    fun chapter(provinceId: String) = "chapter/$provinceId"
}

private data class Tab(val route: String, val label: String, val icon: androidx.compose.ui.graphics.vector.ImageVector)

private val tabs = listOf(
    Tab(Routes.HOME, "册", Icons.Outlined.AutoStories),
    Tab(Routes.CAMERA, "拍", Icons.Outlined.CameraAlt),
    Tab(Routes.SQUARE, "广场", Icons.Outlined.Groups),
    Tab(Routes.PROFILE, "我的", Icons.Outlined.Person),
)

@Composable
fun GuikeNavHost(navController: NavHostController = rememberNavController()) {
    val onboarded by ServiceLocator.settingsRepo.onboarded
        .collectAsStateWithLifecycle(initialValue = null)

    // 首启标记未读出前不渲染（避免闪屏）
    val startRoute = when (onboarded) {
        null -> return
        false -> Routes.ONBOARDING
        else -> Routes.HOME
    }

    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val showBar = currentRoute in tabs.map { it.route }

    Scaffold(
        bottomBar = {
            if (showBar) {
                NavigationBar(containerColor = PaperWhite) {
                    tabs.forEach { tab ->
                        NavigationBarItem(
                            selected = currentRoute == tab.route,
                            onClick = {
                                navController.navigate(tab.route) {
                                    popUpTo(navController.graph.findStartDestination().id) { saveState = true }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            },
                            icon = { Icon(tab.icon, contentDescription = tab.label) },
                            label = { Text(tab.label) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = Amber3,
                                selectedTextColor = Amber3,
                                indicatorColor = CorkBrown.copy(alpha = 0.35f),
                                unselectedIconColor = CaptionGray,
                                unselectedTextColor = CaptionGray,
                            ),
                        )
                    }
                }
            }
        },
    ) { padding ->
        NavHost(
            navController = navController,
            startDestination = startRoute,
            modifier = Modifier.padding(padding),
        ) {
            composable(Routes.ONBOARDING) {
                OnboardingScreen(onDone = {
                    navController.navigate(Routes.HOME) {
                        popUpTo(Routes.ONBOARDING) { inclusive = true }
                    }
                })
            }
            composable(Routes.HOME) {
                DeskScreen(onGoShoot = {
                    navController.navigate(Routes.CAMERA) {
                        popUpTo(navController.graph.findStartDestination().id) { saveState = true }
                        launchSingleTop = true
                        restoreState = true
                    }
                })
            }
            composable(Routes.CAMERA) {
                CameraScreen(onStartGenerating = { navController.navigate(Routes.GENERATING) })
            }
            composable(Routes.GENERATING) {
                GeneratingScreen(
                    onContinueShooting = { navController.popBackStack() },
                    onGoHome = {
                        navController.navigate(Routes.HOME) {
                            popUpTo(navController.graph.findStartDestination().id)
                            launchSingleTop = true
                        }
                    },
                )
            }
            composable(Routes.SQUARE) { SquareScreen() }
            composable(Routes.PROFILE) {
                ProfileScreen(
                    onOpenShowcase = { navController.navigate(Routes.SHOWCASE) },
                    onOpenMap = { navController.navigate(Routes.MAP) },
                    onOpenChallenge = { navController.navigate(Routes.CHALLENGE) },
                    onOpenSettings = { navController.navigate(Routes.SETTINGS) },
                    onOpenPrivacy = { navController.navigate(Routes.PRIVACY) },
                    onOpenSquare = { navController.navigate(Routes.SQUARE) },
                    onOpenBook = { navController.navigate(Routes.HOME) },
                )
            }
            composable(Routes.PRIVACY) {
                PrivacyScreen(onBack = { navController.popBackStack() })
            }
            composable(Routes.SHOWCASE) {
                ShowcaseScreen(onBack = { navController.popBackStack() })
            }
            composable(Routes.MAP) {
                MapScreen(
                    onOpenChapter = { navController.navigate(Routes.chapter(it)) },
                    onOpenGuizhou = { navController.navigate(Routes.GUIZHOU) },
                )
            }
            composable(Routes.GUIZHOU) {
                GuizhouScreen(onBack = { navController.popBackStack() })
            }
            composable(Routes.CHALLENGE) {
                ChallengeScreen(onBack = { navController.popBackStack() })
            }
            composable(Routes.SETTINGS) {
                SettingsScreen(onBack = { navController.popBackStack() })
            }
            composable(
                Routes.CHAPTER,
                arguments = listOf(navArgument("provinceId") { type = NavType.StringType }),
            ) { entry ->
                ChapterScreen(
                    provinceId = entry.arguments?.getString("provinceId").orEmpty(),
                    onBack = { navController.popBackStack() },
                )
            }
        }
    }
}
