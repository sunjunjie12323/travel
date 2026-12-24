package com.guikesong.app.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [Province::class, Visit::class, Sticker::class, PersonTag::class],
    version = 2,
    exportSchema = false,
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun provinceDao(): ProvinceDao
    abstract fun stickerDao(): StickerDao
    abstract fun personTagDao(): PersonTagDao
    abstract fun visitDao(): VisitDao

    companion object {
        fun build(context: Context): AppDatabase =
            Room.databaseBuilder(context, AppDatabase::class.java, "stickers.db")
                .fallbackToDestructiveMigration()
                .build()
    }
}
