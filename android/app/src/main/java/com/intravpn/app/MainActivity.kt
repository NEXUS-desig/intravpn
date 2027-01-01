package com.intravpn.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.button.MaterialButton
import com.google.android.material.materialswitch.MaterialSwitch
import com.wireguard.android.backend.Tunnel
import com.wireguard.crypto.KeyPair
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var tvServer: TextView
    private lateinit var tvUser: TextView
    private lateinit var tvStatus: TextView
    private lateinit var tvDevice: TextView
    private lateinit var tvError: TextView
    private lateinit var tvRx: TextView
    private lateinit var tvTx: TextView
    private lateinit var tvIp: TextView
    private lateinit var tvAbout: TextView
    private lateinit var btnPower: MaterialButton
    private lateinit var btnBind: MaterialButton
    private lateinit var btnLogout: MaterialButton
    private lateinit var switchFull: MaterialSwitch
    private lateinit var rvDevices: RecyclerView

    private val devices = ArrayList<Device>()
    private lateinit var adapter: DeviceAdapter
    private var currentDeviceId: String = ""
    private var pendingConfig: String? = null
    private var connecting = false

    // Android 13+ 需要运行时授权才能在通知栏显示前台服务（VPN 连接）通知
    private val notificationPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    private val vpnPermissionLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val conf = pendingConfig
        pendingConfig = null
        if (result.resultCode == RESULT_OK && conf != null) {
            startVpn(conf)
        } else {
            connecting = false
            toast("已取消 VPN 授权，无法建立连接")
            updateUi()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Session.init(this)
        if (!Session.isLoggedIn) {
            goLogin()
            return
        }
        setContentView(R.layout.activity_main)

        tvServer = findViewById(R.id.tvServer)
        tvUser = findViewById(R.id.tvUser)
        tvStatus = findViewById(R.id.tvStatus)
        tvDevice = findViewById(R.id.tvDevice)
        tvError = findViewById(R.id.tvError)
        tvRx = findViewById(R.id.tvRx)
        tvTx = findViewById(R.id.tvTx)
        tvIp = findViewById(R.id.tvIp)
        tvAbout = findViewById(R.id.tvAbout)
        btnPower = findViewById(R.id.btnPower)
        btnBind = findViewById(R.id.btnBind)
        btnLogout = findViewById(R.id.btnLogout)
        switchFull = findViewById(R.id.switchFull)
        rvDevices = findViewById(R.id.rvDevices)

        currentDeviceId = Session.currentDeviceId
        adapter = DeviceAdapter(devices, { currentDeviceId }) { device, action -> onDeviceAction(device, action) }
        rvDevices.layoutManager = LinearLayoutManager(this)
        rvDevices.adapter = adapter

        btnPower.setOnClickListener { onPowerClicked() }
        btnBind.setOnClickListener { bindThisDevice() }
        btnLogout.setOnClickListener { confirmLogout() }
        switchFull.setOnCheckedChangeListener { _, checked ->
            Session.fullTunnel = checked
            if (TunnelState.state.value == Tunnel.State.UP) toast("已保存，断开重连后生效")
        }

        tvServer.text = Session.serverUrl
        tvUser.text = Session.email
        tvAbout.text = "IntraVPN 1.0.0 · WireGuard 隧道 · ${Build.MANUFACTURER} ${Build.MODEL}"
        switchFull.isChecked = Session.fullTunnel
        updateUi()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        // 订阅隧道状态
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch { TunnelState.state.collect { updateUi() } }
                launch { TunnelState.lastError.collect { updateUi() } }
                launch {
                    while (true) {
                        refreshDevices(silent = true)
                        if (TunnelState.state.value == Tunnel.State.UP) sendHeartbeat()
                        delay(5000)
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (!Session.isLoggedIn) {
            goLogin()
            return
        }
        lifecycleScope.launch { refreshDevices(silent = false) }
    }

    /* ---------------- 数据 ---------------- */

    private suspend fun refreshDevices(silent: Boolean) {
        try {
            val res = ApiClient.request("GET", "/devices")
            val arr = res.optJSONArray("items") ?: return
            val list = ArrayList<Device>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val id = o.getString("id")
                list.add(
                    Device(
                        id = id,
                        name = o.optString("name", "设备"),
                        platform = o.optString("platform", "android"),
                        ip = o.optString("ip", ""),
                        publicKey = o.optString("public_key", ""),
                        online = o.optBoolean("online", false),
                        rx = o.optLong("rx", 0L),
                        tx = o.optLong("tx", 0L),
                        createdAt = o.optString("created_at", ""),
                        hasKey = Session.privateKey(id) != null
                    )
                )
            }
            devices.clear()
            devices.addAll(list)
            if (devices.none { it.id == currentDeviceId }) {
                val preferred = devices.firstOrNull { it.hasKey } ?: devices.firstOrNull()
                currentDeviceId = preferred?.id ?: ""
                Session.currentDeviceId = currentDeviceId
            }
            adapter.notifyDataSetChanged()
            updateUi()
        } catch (e: Exception) {
            if (!silent) toast(e.message ?: "加载设备失败")
            val unauthorized = (e as? ApiException)?.status == 401 || (e.message ?: "").contains("登录已失效")
            if (unauthorized) {
                Session.logout()
                goLogin()
            }
        }
    }

    private suspend fun sendHeartbeat() {
        val id = currentDeviceId
        if (id.isBlank()) return
        try {
            ApiClient.request("POST", "/devices/$id/heartbeat", JSONObject().put("rx", 0).put("tx", 0))
        } catch (_: Exception) {
        }
    }

    /* ---------------- 界面 ---------------- */

    private fun updateUi() {
        val state = TunnelState.state.value
        val err = TunnelState.lastError.value
        val dev = devices.firstOrNull { it.id == currentDeviceId }
        val up = state == Tunnel.State.UP
        if (up || !err.isNullOrBlank()) connecting = false

        if (up) {
            tvStatus.text = "已连接"
            tvStatus.setTextColor(ContextCompat.getColor(this, R.color.green))
            btnPower.text = "断开连接"
            btnPower.isEnabled = true
        } else if (connecting) {
            tvStatus.text = "正在连接…"
            tvStatus.setTextColor(ContextCompat.getColor(this, R.color.amber))
            btnPower.text = "连接中…"
            btnPower.isEnabled = false
        } else {
            tvStatus.text = "未连接"
            tvStatus.setTextColor(ContextCompat.getColor(this, R.color.text))
            btnPower.text = "连接"
            btnPower.isEnabled = dev != null && dev.hasKey
        }

        tvDevice.text = when {
            dev == null -> "还没有绑定设备，点击下方「绑定本机」"
            !dev.hasKey -> "${dev.name} · 该设备在其它终端绑定，本机没有私钥"
            else -> "${dev.name} · ${if (Session.fullTunnel) "全局代理" else "仅内网网段"}"
        }
        tvRx.text = formatBytes(dev?.rx ?: 0L)
        tvTx.text = formatBytes(dev?.tx ?: 0L)
        tvIp.text = dev?.ip?.ifBlank { "—" } ?: "—"
        tvError.text = if (!up && !connecting && !err.isNullOrBlank()) "上次连接失败：$err" else ""
        tvUser.text = Session.email
    }

    private fun onPowerClicked() {
        if (TunnelState.state.value == Tunnel.State.UP) {
            disconnect()
        } else {
            connect()
        }
    }

    /* ---------------- 连接 ---------------- */

    private fun connect() {
        val dev = devices.firstOrNull { it.id == currentDeviceId }
        if (dev == null) {
            toast("请先绑定一台设备")
            return
        }
        if (!dev.hasKey) {
            toast("本机没有该设备的私钥，请先解绑后重新绑定本机")
            return
        }
        connecting = true
        TunnelState.lastError.value = null
        updateUi()
        lifecycleScope.launch {
            try {
                val bundle = ApiClient.request("GET", "/devices/${dev.id}/connection")
                val server = bundle.getJSONObject("server")
                val allowed = if (Session.fullTunnel) bundle.getString("full_tunnel_allowed_ips") else bundle.getString("allowed_ips")
                val privateKey = Session.privateKey(dev.id) ?: throw IllegalStateException("缺少设备私钥")
                val conf = buildString {
                    appendLine("[Interface]")
                    appendLine("PrivateKey = $privateKey")
                    appendLine("Address = ${bundle.getString("address")}")
                    appendLine("DNS = ${server.getString("dns")}")
                    appendLine()
                    appendLine("[Peer]")
                    appendLine("PublicKey = ${server.getString("public_key")}")
                    appendLine("Endpoint = ${server.getString("endpoint")}")
                    appendLine("AllowedIPs = $allowed")
                    appendLine("PersistentKeepalive = 25")
                }
                pendingConfig = conf
                val permissionIntent = VpnService.prepare(this@MainActivity)
                if (permissionIntent != null) {
                    vpnPermissionLauncher.launch(permissionIntent)
                } else {
                    pendingConfig = null
                    startVpn(conf)
                }
            } catch (e: Exception) {
                connecting = false
                TunnelState.lastError.value = e.message ?: "获取连接配置失败"
                updateUi()
            }
        }
    }

    private fun startVpn(conf: String) {
        val intent = Intent(this, IntraVpnService::class.java)
            .setAction(IntraVpnService.ACTION_CONNECT)
            .putExtra(IntraVpnService.EXTRA_CONFIG, conf)
        ContextCompat.startForegroundService(this, intent)
        // 连接结果通过 TunnelState 回流；给一个短超时兜底复位按钮状态
        lifecycleScope.launch {
            delay(8000)
            if (TunnelState.state.value != Tunnel.State.UP && connecting) {
                connecting = false
                updateUi()
            }
        }
    }

    private fun disconnect() {
        connecting = false
        startService(Intent(this, IntraVpnService::class.java).setAction(IntraVpnService.ACTION_DISCONNECT))
    }

    /* ---------------- 设备管理 ---------------- */

    private fun bindThisDevice() {
        lifecycleScope.launch {
            try {
                val kp = KeyPair()
                val privateKey = kp.privateKey.toBase64()
                val publicKey = kp.publicKey.toBase64()
                val model = "${Build.MANUFACTURER} ${Build.MODEL}".trim().ifBlank { "Android 设备" }.take(40)
                val body = JSONObject()
                    .put("name", model)
                    .put("platform", "android")
                    .put("public_key", publicKey)
                val bundle = ApiClient.request("POST", "/devices", body)
                val device = bundle.getJSONObject("device")
                val id = device.getString("id")
                Session.savePrivateKey(id, privateKey)
                currentDeviceId = id
                Session.currentDeviceId = id
                toast("绑定成功，已分配内网 IP ${device.getString("ip")}")
                refreshDevices(silent = false)
            } catch (e: Exception) {
                toast(e.message ?: "绑定失败")
            }
        }
    }

    private fun onDeviceAction(device: Device, action: String) {
        when (action) {
            "select" -> {
                if (TunnelState.state.value == Tunnel.State.UP) {
                    toast("请先断开当前连接再切换设备")
                    return
                }
                if (!device.hasKey) {
                    toast("该设备在其它终端绑定，本机没有私钥，无法用于连接")
                    return
                }
                currentDeviceId = device.id
                Session.currentDeviceId = device.id
                adapter.notifyDataSetChanged()
                updateUi()
            }
            "remove" -> confirmRemove(device)
        }
    }

    private fun confirmRemove(device: Device) {
        AlertDialog.Builder(this)
            .setTitle("解绑设备")
            .setMessage("确定解绑「${device.name}」吗？解绑后该设备将立即失去内网访问权限，本机保存的私钥也会被删除。")
            .setNegativeButton("取消", null)
            .setPositiveButton("确认解绑") { _, _ ->
                lifecycleScope.launch {
                    try {
                        if (TunnelState.state.value == Tunnel.State.UP && device.id == currentDeviceId) disconnect()
                        ApiClient.request("DELETE", "/devices/${device.id}")
                        Session.deletePrivateKey(device.id)
                        toast("设备已解绑")
                        refreshDevices(silent = false)
                    } catch (e: Exception) {
                        toast(e.message ?: "解绑失败")
                    }
                }
            }
            .show()
    }

    private fun confirmLogout() {
        AlertDialog.Builder(this)
            .setTitle("退出登录")
            .setMessage("退出后需要重新输入账号密码登录，本机已绑定的设备密钥会保留。")
            .setNegativeButton("取消", null)
            .setPositiveButton("退出") { _, _ ->
                if (TunnelState.state.value == Tunnel.State.UP) disconnect()
                Session.logout()
                goLogin()
            }
            .show()
    }

    private fun goLogin() {
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }

    private fun toast(msg: String) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
    }

    private fun formatBytes(n: Long): String {
        if (n < 1024) return "$n B"
        val units = arrayOf("KB", "MB", "GB", "TB")
        var v = n.toDouble() / 1024.0
        var i = 0
        while (v >= 1024 && i < units.size - 1) {
            v /= 1024.0
            i++
        }
        return if (v >= 100) String.format(Locale.US, "%.0f %s", v, units[i]) else String.format(Locale.US, "%.1f %s", v, units[i])
    }
}
