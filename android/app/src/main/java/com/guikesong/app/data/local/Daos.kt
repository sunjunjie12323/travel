package com.guikesong.app.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface ProvinceDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(province: Province)

    @Query("SELECT * FROM provinces ORDER BY sortOrder ASC")
    fun observeAll(): Flow<List<Province>>

    @Query("SELECT * FROM provinces WHERE id = :id")
    suspend fun get(id: String): Province?

    @Query("SELECT COUNT(*) FROM provinces")
    suspend fun count(): Int

    /** 目录排序用：一次性读出全部省份（含 sortOrder） */
    @Query("SELECT * FROM provinces ORDER BY sortOrder ASC")
    suspend fun all(): List<Province>

    /** 目录排序（§3.3 可拖动排序）：只改顺序，不动章节内容 */
    @Query("UPDATE provinces SET sortOrder = :sortOrder WHERE id = :id")
    suspend fun updateSortOrder(id: String, sortOrder: Int)

    /** 章节扉页底色（§3.3：该章关键帧主色柔和均值） */
    @Query("UPDATE provinces SET coverColor = :coverColor WHERE id = :id")
    suspend fun updateCoverColor(id: String, coverColor: Int)
}

@Dao
interface StickerDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(sticker: Sticker)

    @Update
    suspend fun update(sticker: Sticker)

    @Query("SELECT * FROM stickers WHERE deletedAt IS NULL ORDER BY takenAt DESC")
    fun observeAll(): Flow<List<Sticker>>

    @Query("SELECT * FROM stickers WHERE provinceId = :provinceId AND deletedAt IS NULL ORDER BY pageNo ASC, takenAt ASC")
    fun observeByProvince(provinceId: String): Flow<List<Sticker>>

    @Query("SELECT * FROM stickers WHERE isFavorite = 1 AND deletedAt IS NULL ORDER BY takenAt DESC")
    fun observeFavorites(): Flow<List<Sticker>>

    @Query("SELECT COUNT(*) FROM stickers WHERE isFavorite = 1 AND deletedAt IS NULL")
    suspend fun favoriteCount(): Int

    /** 桌面上的贴纸（未贴入账本） */
    @Query("SELECT * FROM stickers WHERE placed = 0 AND deletedAt IS NULL ORDER BY takenAt DESC")
    fun observeDesk(): Flow<List<Sticker>>

    @Query("UPDATE stickers SET placed = 1, pageNo = :pageNo, posX = :x, posY = :y WHERE id = :id")
    suspend fun markPlaced(id: String, pageNo: Int, x: Float, y: Float)

    @Query("SELECT * FROM stickers WHERE id = :id")
    suspend fun get(id: String): Sticker?

    @Query("SELECT COUNT(*) FROM stickers WHERE provinceId = :provinceId AND deletedAt IS NULL")
    suspend fun countByProvince(provinceId: String): Int

    @Query("SELECT provinceId, COUNT(*) AS cnt FROM stickers WHERE deletedAt IS NULL GROUP BY provinceId")
    fun observeCountsByProvince(): Flow<List<ProvinceCount>>

    @Query("SELECT regionCode, COUNT(*) AS cnt FROM stickers WHERE deletedAt IS NULL AND regionCode IS NOT NULL GROUP BY regionCode")
    fun observeCountsByRegion(): Flow<List<RegionCount>>

    @Query("UPDATE stickers SET deletedAt = :deletedAt WHERE id = :id")
    suspend fun softDelete(id: String, deletedAt: Long)

    @Query("SELECT * FROM stickers WHERE deletedAt IS NOT NULL AND deletedAt < :before")
    suspend fun expiredTrash(before: Long): List<Sticker>

    @Query("DELETE FROM stickers WHERE id = :id")
    suspend fun purge(id: String)
}

data class ProvinceCount(val provinceId: String, val cnt: Int)
data class RegionCount(val regionCode: String, val cnt: Int)

@Dao
interface PersonTagDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(tag: PersonTag)

    @Query("SELECT * FROM person_tags ORDER BY useCount DESC LIMIT 20")
    fun observeTop(): Flow<List<PersonTag>>

    @Query("SELECT * FROM person_tags WHERE name = :name")
    suspend fun get(name: String): PersonTag?
}

@Dao
interface VisitDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(visit: Visit)

    @Query("SELECT * FROM visits WHERE provinceId = :provinceId ORDER BY startDate ASC")
    fun observeByProvince(provinceId: String): Flow<List<Visit>>
}
