package com.miragex.desk

import android.app.PendingIntent
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.content.ContextCompat

/**
 * Android Quick Settings pull-down tile for one-tap Mirage-X VPN toggling.
 */
class MirageXTileService : TileService() {

    private val listener: (Boolean) -> Unit = { updateTileState() }

    override fun onStartListening() {
        super.onStartListening()
        CoreProcessManager.addVpnListener(listener)
        updateTileState()
    }

    override fun onStopListening() {
        CoreProcessManager.removeVpnListener(listener)
        super.onStopListening()
    }

    override fun onClick() {
        super.onClick()
        if (CoreProcessManager.isVpnRunning()) {
            startService(
                Intent(this, MirageXVpnService::class.java)
                    .setAction(MirageXVpnService.ACTION_STOP)
            )
            return
        }
        val prep = VpnService.prepare(this)
        if (prep == null) {
            ContextCompat.startForegroundService(
                this,
                Intent(this, MirageXVpnService::class.java)
                    .setAction(MirageXVpnService.ACTION_START)
            )
        } else {
            val openApp = Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val pi = PendingIntent.getActivity(
                    this,
                    2,
                    openApp,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                )
                startActivityAndCollapse(pi)
            } else {
                @Suppress("DEPRECATION")
                startActivityAndCollapse(openApp)
            }
        }
    }

    private fun updateTileState() {
        val tile = qsTile ?: return
        val running = CoreProcessManager.isVpnRunning()
        tile.state = if (running) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.subtitle = if (running) "已连接" else "已断开"
        }
        tile.updateTile()
    }
}
