package com.intravpn.app

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.button.MaterialButton

class DeviceAdapter(
    private val items: List<Device>,
    private val currentId: () -> String,
    private val onAction: (Device, String) -> Unit
) : RecyclerView.Adapter<DeviceAdapter.VH>() {

    class VH(view: View) : RecyclerView.ViewHolder(view) {
        val tvName: TextView = view.findViewById(R.id.tvName)
        val tvMeta: TextView = view.findViewById(R.id.tvMeta)
        val tvTraffic: TextView = view.findViewById(R.id.tvTraffic)
        val btnSelect: MaterialButton = view.findViewById(R.id.btnSelect)
        val btnRemove: MaterialButton = view.findViewById(R.id.btnRemove)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_device, parent, false)
        return VH(view)
    }

    override fun onBindViewHolder(holder: VH, position: Int) {
        val d = items[position]
        val isCurrent = d.id == currentId()
        holder.tvName.text = buildString {
            append(d.name)
            if (isCurrent) append("  · 当前")
            if (!d.hasKey) append("  · 仅查看")
        }
        val online = if (d.online) "在线" else "离线"
        holder.tvMeta.text = "$online · ${platformLabel(d.platform)} · ${d.ip}"
        holder.tvTraffic.text = "↓ ${formatBytes(d.rx)}  ↑ ${formatBytes(d.tx)}"
        holder.btnSelect.visibility = if (isCurrent) View.INVISIBLE else View.VISIBLE
        holder.btnSelect.setOnClickListener { onAction(d, "select") }
        holder.btnRemove.setOnClickListener { onAction(d, "remove") }
    }

    override fun getItemCount(): Int = items.size

    private fun platformLabel(p: String): String = when (p) {
        "android" -> "Android"
        "windows" -> "Windows"
        "linux" -> "Linux"
        "macos" -> "macOS"
        else -> p.ifBlank { "未知" }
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
        return if (v >= 100) String.format("%.0f %s", v, units[i]) else String.format("%.1f %s", v, units[i])
    }
}
