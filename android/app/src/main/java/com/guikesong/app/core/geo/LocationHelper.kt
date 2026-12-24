package com.guikesong.app.core.geo

import android.annotation.SuppressLint
import android.content.Context
import android.location.Geocoder
import android.os.Build
import com.google.android.gms.location.LocationServices
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.coroutines.resume

/**
 * 定位与省份识别（§3.3）：
 * - MVP 用系统 FusedLocation + Geocoder 逆地理编码取省级名；
 * - 正式版按文档切换腾讯定位 SDK（GCJ-02），此处预留同一数据出口；
 * - 无权限/失败返回 null，UI 弹省份选择列表，不阻断拍摄。
 */
class LocationHelper(private val context: Context) {

    data class Result(
        val provinceId: String?,
        val provinceName: String?,
        val city: String?,
        val placeDetail: String?,
        val latitude: Double,
        val longitude: Double,
    )

    private val fused = LocationServices.getFusedLocationProviderClient(context)

    @SuppressLint("MissingPermission") // 权限在 UI 层校验后调用
    suspend fun locate(): Result? {
        val location = suspendCancellableCoroutine<android.location.Location?> { cont ->
            runCatching {
                fused.lastLocation
                    .addOnSuccessListener { cont.resume(it) }
                    .addOnFailureListener { cont.resume(null) }
            }.onFailure { cont.resume(null) }
        } ?: return null

        val geo = reverseGeocode(location.latitude, location.longitude)
        val provinceName = geo?.first
        return Result(
            provinceId = provinceName?.let { ChinaProvinces.idOf(it) },
            provinceName = provinceName,
            city = geo?.second,
            placeDetail = geo?.third,
            latitude = location.latitude,
            longitude = location.longitude,
        )
    }

    /** 逆地理编码 → (省, 市, 地点) */
    private suspend fun reverseGeocode(lat: Double, lng: Double): Triple<String?, String?, String?>? =
        withContext(Dispatchers.IO) {
            runCatching {
                val geocoder = Geocoder(context, Locale.CHINA)
                if (Build.VERSION.SDK_INT >= 33) {
                    suspendCancellableCoroutine { cont ->
                        geocoder.getFromLocation(lat, lng, 1) { list ->
                            cont.resume(list.firstOrNull()?.let {
                                Triple(it.adminArea, it.locality, it.featureName)
                            })
                        }
                    }
                } else {
                    @Suppress("DEPRECATION")
                    geocoder.getFromLocation(lat, lng, 1)?.firstOrNull()?.let {
                        Triple(it.adminArea, it.locality, it.featureName)
                    }
                }
            }.getOrNull()
        }
}
