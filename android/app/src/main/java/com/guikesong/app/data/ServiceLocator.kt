package com.guikesong.app.data

import android.content.Context
import com.guikesong.app.data.local.AppDatabase
import com.guikesong.app.data.repo.StickerRepository
import com.guikesong.app.data.settings.SettingsRepository

object ServiceLocator {
    lateinit var appContext: Context
        private set
    lateinit var db: AppDatabase
        private set

    val stickerRepo: StickerRepository by lazy { StickerRepository(db, appContext) }
    val settingsRepo: SettingsRepository by lazy { SettingsRepository(appContext) }

    fun init(context: Context) {
        appContext = context.applicationContext
        db = AppDatabase.build(appContext)
    }
}
