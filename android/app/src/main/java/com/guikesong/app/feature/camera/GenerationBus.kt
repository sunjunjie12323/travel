package com.guikesong.app.feature.camera

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** 拍摄 → AI 生成 的全局状态（生成页与后台处理解耦） */
object GenerationBus {
    sealed class State {
        data object Idle : State()
        data class Working(val progress: Float) : State()
        data class Done(val stickerId: String) : State()
        data object Failed : State()
    }

    private val _state = MutableStateFlow<State>(State.Idle)
    val state: StateFlow<State> = _state

    fun working(progress: Float) {
        _state.value = State.Working(progress.coerceIn(0f, 0.95f))
    }

    fun done(stickerId: String) {
        _state.value = State.Done(stickerId)
    }

    fun failed() {
        _state.value = State.Failed
    }

    fun reset() {
        _state.value = State.Idle
    }
}
