package com.intravpn.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import androidx.core.app.NotificationCompat
import com.wireguard.android.backend.GoBackend
import com.wireguard.android.backend.Tunnel
import com.wireguard.config.Config
import java.io.BufferedReader
import java.io.StringReader
import kotlin.concurrent.thread

/**
 * 基于 WireGuard 官方 Android 库（GoBackend / wireguard-go）的 VpnService。
 * 连接时把完整配置（含私钥）通过 Intent 传入，由 Config.parse 解析后交给 GoBackend 建立隧道。
 */
class IntraVpnService : VpnService(), Tunnel {

    private lateinit var backend: GoBackend

    override fun onCreate() {
        super.onCreate()
        backend = GoBackend(this)
        createChannel()
    }

    override fun getName(): String = "IntraVPN"

    override fun onStateChange(newState: Tunnel.State) {
        TunnelState.state.value = newState
        if (newState == Tunnel.State.UP) {
            TunnelState.connectedSince.value = System.currentTimeMillis()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_CONNECT -> {
                val text = intent.getStringExtra(EXTRA_CONFIG)
                if (text.isNullOrBlank()) {
                    stopSelf()
                    return START_NOT_STICKY
                }
                startForegroundCompat(buildNotification("正在连接内网…"))
                thread(name = "vpn-connect") {
                    try {
                        val config = Config.parse(BufferedReader(StringReader(text)))
                        backend.setState(this, Tunnel.State.UP, config)
                        TunnelState.lastError.value = null
                        notify("已连接")
                    } catch (e: Exception) {
                        TunnelState.lastError.value = e.message ?: "建立隧道失败"
                        TunnelState.state.value = Tunnel.State.DOWN
                        stopForeground(Service.STOP_FOREGROUND_REMOVE)
                        stopSelf()
                    }
                }
            }

            ACTION_DISCONNECT -> {
                thread(name = "vpn-disconnect") {
                    try {
                        backend.setState(this, Tunnel.State.DOWN, null)
                    } catch (_: Exception) {
                    }
                    TunnelState.state.value = Tunnel.State.DOWN
                    stopForeground(Service.STOP_FOREGROUND_REMOVE)
                    stopSelf()
                }
            }
        }
        return START_NOT_STICKY
    }

    override fun onRevoke() {
        thread(name = "vpn-revoke") {
            try {
                backend.setState(this, Tunnel.State.DOWN, null)
            } catch (_: Exception) {
            }
            TunnelState.state.value = Tunnel.State.DOWN
            stopForeground(Service.STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
        super.onRevoke()
    }

    /** Android 14+ 要求显式声明前台服务类型（manifest 中为 specialUse），低版本沿用两参调用。 */
    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notification)
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "VPN 连接状态", NotificationManager.IMPORTANCE_LOW)
            channel.description = "显示 IntraVPN 隧道运行状态"
            val manager = getSystemService(NotificationManager::class.java)
            manager?.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(text: String): Notification {
        val openIntent = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_vpn)
            .setContentTitle("IntraVPN")
            .setContentText(text)
            .setContentIntent(openIntent)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun notify(text: String) {
        val manager = getSystemService(NotificationManager::class.java)
        manager?.notify(NOTIF_ID, buildNotification(text))
    }

    companion object {
        const val ACTION_CONNECT = "com.intravpn.app.action.CONNECT"
        const val ACTION_DISCONNECT = "com.intravpn.app.action.DISCONNECT"
        const val EXTRA_CONFIG = "config"
        private const val CHANNEL_ID = "intravpn_vpn"
        private const val NOTIF_ID = 1001
    }
}
