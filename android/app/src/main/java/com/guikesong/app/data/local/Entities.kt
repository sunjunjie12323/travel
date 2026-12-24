package com.guikesong.app.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

/** 省份章节 */
@Entity(tableName = "provinces")
data class Province(
    @PrimaryKey val id: String,
    val name: String,
    val firstVisitAt: Long,
    val sortOrder: Int,
    val coverColor: Int?,
)

/** 到访批次 */
@Entity(tableName = "visits")
data class Visit(
    @PrimaryKey val id: String,
    val provinceId: String,
    val startDate: Long,
    val endDate: Long,
)

/** 贴纸 —— 核心实体（数据模型 §6.1，含 v2.0 扩展字段） */
@Entity(tableName = "stickers")
data class Sticker(
    @PrimaryKey val id: String,
    val videoPath: String,
    val keyframePath: String,
    val cutoutPath: String?,
    val thumbPath: String,
    val provinceId: String,
    val visitId: String?,
    val city: String?,
    val placeDetail: String?,
    val latitude: Double?,
    val longitude: Double?,
    val takenAt: Long,
    val personTags: String,       // JSON 数组，≤3
    val message: String,          // 寄语，≤200 字
    val styleId: Int,             // 0 原图/1 油画/2 卡通/3 贴纸风/4 蜡染/5 苗绣/6 抽象编辑(AI)/7 剪纸(v2.1)/8 农民画(v2.1)
    val pageNo: Int,
    val posX: Float,
    val posY: Float,
    val rotation: Float,
    val scale: Float,
    val isFavorite: Boolean,
    val showcaseX: Float?,
    val showcaseY: Float?,
    val placed: Boolean,           // v3.0：false=还躺在桌面上，true=已贴入账本
    val muted: Boolean,
    val privateOnly: Boolean,
    val poiId: String?,
    val regionCode: String?,
    val deletedAt: Long?,
)

/** 人物标签 */
@Entity(tableName = "person_tags")
data class PersonTag(
    @PrimaryKey val name: String,
    val useCount: Int,
)
