package com.guikesong.app.data.trip

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import org.json.JSONArray
import org.json.JSONObject

private val Context.tripStore by preferencesDataStore(name = "guikesong_trips")

/**
 * 行程本地存储：整条行程以 JSON 存在 DataStore 里。
 *
 * 结构刻意与 Web 端 `itineraries[]` 对齐（id/title/city/startDate/endDate/days/...），
 * 这样「探索结果 → 加入行程」在两端产生同样的数据形状，后续做同步时不用再翻译一层。
 */
class TripStore(private val context: Context) {

    private val keyTrips = stringPreferencesKey("itineraries_json")

    val trips: Flow<List<JSONObject>> = context.tripStore.data.map { prefs ->
        parseArray(prefs[keyTrips])
    }

    suspend fun add(trip: JSONObject) {
        context.tripStore.edit { prefs ->
            val current = parseArray(prefs[keyTrips]).toMutableList()
            current.removeAll { it.optString("id") == trip.optString("id") }
            current.add(0, trip)
            prefs[keyTrips] = JSONArray(current).toString()
        }
    }

    suspend fun remove(id: String) {
        context.tripStore.edit { prefs ->
            val current = parseArray(prefs[keyTrips]).filterNot { it.optString("id") == id }
            prefs[keyTrips] = JSONArray(current).toString()
        }
    }

    private fun parseArray(raw: String?): List<JSONObject> {
        if (raw.isNullOrBlank()) return emptyList()
        return runCatching {
            val array = JSONArray(raw)
            (0 until array.length()).mapNotNull { array.optJSONObject(it) }
        }.getOrDefault(emptyList())
    }
}
