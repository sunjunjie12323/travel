package com.guikesong.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.guikesong.app.ui.navigation.GuikeNavHost
import com.guikesong.app.ui.theme.GuikeSongTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            GuikeSongTheme {
                GuikeNavHost()
            }
        }
    }
}
