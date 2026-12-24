package com.guikesong.app.data.settings

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore by preferencesDataStore(name = "guikesong_settings")

class SettingsRepository(private val context: Context) {

    private val keyGlobalMute = booleanPreferencesKey("global_mute")
    private val keyLockRotation = booleanPreferencesKey("lock_rotation")
    private val keyShowcaseMotto = stringPreferencesKey("showcase_motto")
    private val keyOnboarded = booleanPreferencesKey("onboarded")
    private val keyProfileName = stringPreferencesKey("profile_name")
    private val keyProfileBio = stringPreferencesKey("profile_bio")
    private val keyJournalPublic = booleanPreferencesKey("journal_public")
    private val keyPrivacyLevel = stringPreferencesKey("privacy_level")
    private val keyRecentProvinces = stringPreferencesKey("recent_provinces")

    val globalMute: Flow<Boolean> = context.dataStore.data.map { it[keyGlobalMute] ?: false }
    val lockRotation: Flow<Boolean> = context.dataStore.data.map { it[keyLockRotation] ?: false }
    val showcaseMotto: Flow<String> = context.dataStore.data.map { it[keyShowcaseMotto] ?: "" }
    val onboarded: Flow<Boolean> = context.dataStore.data.map { it[keyOnboarded] ?: false }
    val profileName: Flow<String> = context.dataStore.data.map { it[keyProfileName] ?: "" }
    val profileBio: Flow<String> = context.dataStore.data.map { it[keyProfileBio] ?: "" }
    val journalPublic: Flow<Boolean> = context.dataStore.data.map { it[keyJournalPublic] ?: false }
    val privacyLevel: Flow<String> = context.dataStore.data.map { it[keyPrivacyLevel] ?: "private" }

    /** 最近用过的省级行政区 id（§3.3：省份选择器最近三次置顶） */
    val recentProvinces: Flow<List<String>> = context.dataStore.data.map { prefs ->
        prefs[keyRecentProvinces].orEmpty().split(',').filter { it.isNotBlank() }
    }

    suspend fun setGlobalMute(v: Boolean) {
        context.dataStore.edit { it[keyGlobalMute] = v }
    }

    suspend fun setLockRotation(v: Boolean) {
        context.dataStore.edit { it[keyLockRotation] = v }
    }

    suspend fun setShowcaseMotto(v: String) {
        context.dataStore.edit { it[keyShowcaseMotto] = v.take(30) }
    }

    suspend fun setOnboarded() {
        context.dataStore.edit { it[keyOnboarded] = true }
    }

    suspend fun setProfile(name: String, bio: String) {
        context.dataStore.edit {
            it[keyProfileName] = name.take(20)
            it[keyProfileBio] = bio.take(60)
        }
    }

    suspend fun setJournalPublic(v: Boolean) {
        context.dataStore.edit { it[keyJournalPublic] = v }
    }

    /** 记一次省份选择：去重、只留最近 3 个 */
    suspend fun pushRecentProvince(id: String) {
        if (id.isBlank()) return
        context.dataStore.edit { prefs ->
            val current = prefs[keyRecentProvinces].orEmpty().split(',').filter { it.isNotBlank() }
            prefs[keyRecentProvinces] = (listOf(id) + current.filter { it != id }).take(3).joinToString(",")
        }
    }

    suspend fun setPrivacyLevel(v: String) {
        context.dataStore.edit {
            it[keyPrivacyLevel] = v
            it[keyJournalPublic] = v != "private"
        }
    }
}
