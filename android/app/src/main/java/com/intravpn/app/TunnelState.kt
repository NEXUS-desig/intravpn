package com.intravpn.app

import com.wireguard.android.backend.Tunnel
import kotlinx.coroutines.flow.MutableStateFlow

/** 隧道状态总线：Service 写入，Activity 订阅。 */
object TunnelState {
    val state = MutableStateFlow(Tunnel.State.DOWN)
    val lastError = MutableStateFlow<String?>(null)
    val connectedSince = MutableStateFlow(0L)
}
