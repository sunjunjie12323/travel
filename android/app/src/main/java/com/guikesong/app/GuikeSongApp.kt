package com.guikesong.app

import android.app.Application
import com.guikesong.app.data.ServiceLocator

class GuikeSongApp : Application() {
    override fun onCreate() {
        super.onCreate()
        ServiceLocator.init(this)
    }
}
