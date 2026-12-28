package com.miragex.desk

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import androidx.core.app.NotificationCompat
import java.util.concurrent.Executors

/**
 * Android VpnService that captures device-wide IPv4 TCP/UDP & DNS traffic without root,
 * excludes Mirage-X's own UID to prevent routing loops, and hands the live TUN FD to
 * libmiragexcore.so via LocalSocket (SCM_RIGHTS).
 */
class MirageXVpnService : VpnService() {

    companion object {
        private const val TAG = "MirageXVpn"
        private const val CHANNEL_ID = "miragex_vpn"
        private const val NOTIFICATION_ID = 1001
        const val ACTION_START = "com.miragex.desk.action.START_VPN"
        const val ACTION_STOP = "com.miragex.desk.action.STOP_VPN"
    }

    private val worker = Executors.newSingleThreadExecutor()
    @Volatile
    private var vpnInterface: ParcelFileDescriptor? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                worker.execute { stopVpnInternal() }
                return START_NOT_STICKY
            }
            else -> {
                startForegroundCompat(buildNotification())
                worker.execute { startVpnInternal() }
                return START_STICKY
            }
        }
    }

    private fun startVpnInternal() {
        try {
            if (!CoreProcessManager.ensureStarted(applicationContext)) {
                Log.e(TAG, "Core process failed to start; aborting VPN")
                stopVpnInternal()
                return
            }

            // Close any previous VPN FD before creating a new interface.
            vpnInterface?.let { old ->
                CoreProcessManager.detachTun(applicationContext)
                try {
                    old.close()
                } catch (_: Throwable) {
                }
                vpnInterface = null
            }

            val builder = Builder()
                .setSession("Mirage-X")
                .setMtu(1500)
                .addAddress("198.18.0.1", 24)
                .addRoute("0.0.0.0", 0)
                .addDnsServer("198.18.0.2")

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                builder.setMetered(false)
            }

            // Exclude our own package (and child libmiragexcore.so under the same UID) to prevent VPN loops.
            try {
                builder.addDisallowedApplication(packageName)
            } catch (e: Throwable) {
                Log.w(TAG, "addDisallowedApplication failed: ${e.message}")
            }

            val pfd = builder.establish()
            if (pfd == null) {
                Log.e(TAG, "VpnService.Builder.establish() returned null (permission revoked?)")
                stopVpnInternal()
                return
            }

            vpnInterface = pfd
            val attached = CoreProcessManager.attachTunFd(applicationContext, pfd.fileDescriptor)
            if (!attached) {
                Log.e(TAG, "Core failed to attach TUN FD")
                stopVpnInternal()
                return
            }

            CoreProcessManager.setVpnRunning(true)
            Log.i(TAG, "Mirage-X Android VPN active")
        } catch (e: Throwable) {
            Log.e(TAG, "VPN startup error", e)
            stopVpnInternal()
        }
    }

    private fun stopVpnInternal() {
        try {
            CoreProcessManager.detachTun(applicationContext)
        } catch (_: Throwable) {
        }
        try {
            vpnInterface?.close()
        } catch (_: Throwable) {
        }
        vpnInterface = null
        CoreProcessManager.setVpnRunning(false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    override fun onRevoke() {
        worker.execute { stopVpnInternal() }
        super.onRevoke()
    }

    override fun onDestroy() {
        worker.execute { stopVpnInternal() }
        worker.shutdown()
        super.onDestroy()
    }

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun buildNotification(): Notification {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.vpn_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                setShowBadge(false)
            }
            nm.createNotificationChannel(channel)
        }

        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, MirageXVpnService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_vpn_tile)
            .setContentTitle(getString(R.string.vpn_notif_title))
            .setContentText(getString(R.string.vpn_notif_text))
            .setOngoing(true)
            .setContentIntent(openIntent)
            .addAction(0, getString(R.string.vpn_stop_action), stopIntent)
            .build()
    }
}
