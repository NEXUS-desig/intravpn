package com.intravpn.app

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import com.google.android.material.textfield.TextInputEditText
import com.google.android.material.textfield.TextInputLayout
import kotlinx.coroutines.launch
import org.json.JSONObject

class LoginActivity : AppCompatActivity() {

    private lateinit var etServer: TextInputEditText
    private lateinit var etEmail: TextInputEditText
    private lateinit var etName: TextInputEditText
    private lateinit var etPassword: TextInputEditText
    private lateinit var etInvite: TextInputEditText
    private lateinit var tilName: TextInputLayout
    private lateinit var tilInvite: TextInputLayout
    private lateinit var tvError: TextView
    private lateinit var tvSwitch: TextView
    private lateinit var tvSwitchHint: TextView
    private lateinit var btnLogin: MaterialButton
    private var registerMode = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Session.init(this)
        if (Session.isLoggedIn) {
            goMain()
            return
        }
        setContentView(R.layout.activity_login)

        etServer = findViewById(R.id.etServer)
        etEmail = findViewById(R.id.etEmail)
        etName = findViewById(R.id.etName)
        etPassword = findViewById(R.id.etPassword)
        etInvite = findViewById(R.id.etInvite)
        tilName = findViewById(R.id.tilName)
        tilInvite = findViewById(R.id.tilInvite)
        tvError = findViewById(R.id.tvError)
        tvSwitch = findViewById(R.id.tvSwitch)
        tvSwitchHint = findViewById(R.id.tvSwitchHint)
        btnLogin = findViewById(R.id.btnLogin)

        etServer.setText(Session.serverUrl)
        btnLogin.setOnClickListener { submit() }
        tvSwitch.setOnClickListener {
            registerMode = !registerMode
            applyMode()
        }
    }

    private fun applyMode() {
        tilName.visibility = if (registerMode) View.VISIBLE else View.GONE
        tilInvite.visibility = if (registerMode) View.VISIBLE else View.GONE
        btnLogin.text = if (registerMode) "注册并登录" else "登 录"
        tvSwitch.text = if (registerMode) "返回登录" else "注册新账号"
        tvSwitchHint.text = if (registerMode) "已有账号？" else "还没有账号？"
        tvError.text = ""
    }

    private fun submit() {
        val server = etServer.text?.toString()?.trim().orEmpty().ifEmpty { "http://10.0.2.2:8000" }
        val email = etEmail.text?.toString()?.trim().orEmpty()
        val password = etPassword.text?.toString().orEmpty()
        if (!server.startsWith("http://") && !server.startsWith("https://")) {
            tvError.text = "服务器地址需以 http:// 或 https:// 开头"
            return
        }
        if (email.isEmpty() || password.isEmpty()) {
            tvError.text = "请填写邮箱和密码"
            return
        }
        if (registerMode && password.length < 8) {
            tvError.text = "密码至少 8 位"
            return
        }
        tvError.text = ""
        btnLogin.isEnabled = false
        val originText = btnLogin.text
        btnLogin.text = if (registerMode) "注册中…" else "登录中…"

        lifecycleScope.launch {
            try {
                val body = JSONObject().put("email", email).put("password", password)
                val path: String
                if (registerMode) {
                    body.put("name", etName.text?.toString()?.trim().orEmpty())
                    body.put("invite_code", etInvite.text?.toString()?.trim()?.uppercase().orEmpty())
                    path = "/auth/register"
                } else {
                    path = "/auth/login"
                }
                val res = ApiClient.request("POST", path, body)
                val user = res.optJSONObject("user") ?: JSONObject()
                Session.saveLogin(server, res.getString("token"), user.optString("email", email), user.optString("name", ""))
                goMain()
            } catch (e: Exception) {
                tvError.text = e.message ?: "操作失败"
            } finally {
                btnLogin.isEnabled = true
                btnLogin.text = originText
            }
        }
    }

    private fun goMain() {
        startActivity(Intent(this, MainActivity::class.java))
        finish()
    }
}
