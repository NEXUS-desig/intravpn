package com.intravpn.app

data class Device(
    val id: String,
    val name: String,
    val platform: String,
    val ip: String,
    val publicKey: String,
    val online: Boolean,
    val rx: Long,
    val tx: Long,
    val createdAt: String,
    val hasKey: Boolean
)
