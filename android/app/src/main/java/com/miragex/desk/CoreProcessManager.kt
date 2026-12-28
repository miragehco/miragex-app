package com.miragex.desk

import android.content.Context
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.util.Log
import java.io.File
import java.io.FileDescriptor
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Manages the embedded Mirage-X Core binary (libmiragexcore.so), which bundles both the
 * standalone Go proxy kernel (MX-Morph v2 + gVisor TCP/UDP TUN + Split DNS) and the
 * responsive Mirage-X Desk mobile Web UI on 127.0.0.1:19097.
 */
object CoreProcessManager {
    private const val TAG = "MirageXCore"
    const val CTL_ADDR = "127.0.0.1:19097"
    const val UI_URL = "http://$CTL_ADDR/"

    private val lock = Any()
    @Volatile
    private var coreProcess: Process? = null
    private val vpnRunning = AtomicBoolean(false)
    private val listeners = CopyOnWriteArrayList<(Boolean) -> Unit>()

    fun isVpnRunning(): Boolean = vpnRunning.get()

    fun addVpnListener(listener: (Boolean) -> Unit) {
        listeners.add(listener)
    }

    fun removeVpnListener(listener: (Boolean) -> Unit) {
        listeners.remove(listener)
    }

    internal fun setVpnRunning(running: Boolean) {
        vpnRunning.set(running)
        for (l in listeners) {
            try {
                l(running)
            } catch (_: Throwable) {
            }
        }
    }

    fun tunSocketPath(context: Context): String =
        File(context.filesDir, "tun.sock").absolutePath

    fun configFile(context: Context): File =
        File(context.filesDir, "config.yaml")

    fun ensureStarted(context: Context): Boolean {
        if (isKernelHealthy()) {
            return true
        }
        synchronized(lock) {
            if (isKernelHealthy()) {
                return true
            }
            coreProcess?.let { proc ->
                if (proc.isAlive) {
                    return waitForHealthy(6000)
                }
            }

            val nativeLibDir = context.applicationInfo.nativeLibraryDir
            val coreBin = File(nativeLibDir, "libmiragexcore.so")
            if (!coreBin.exists()) {
                Log.e(TAG, "Core binary missing at ${coreBin.absolutePath}")
                return false
            }

            val workDir = context.filesDir
            val cfgFile = configFile(context)
            val sockPath = tunSocketPath(context)
            File(sockPath).delete()

            val pb = ProcessBuilder(
                coreBin.absolutePath,
                "-headless",
                "-d", workDir.absolutePath,
                "-f", cfgFile.absolutePath,
                "-ext-ctl", CTL_ADDR,
                "-android-tun-sock", sockPath
            )
            pb.directory(workDir)
            pb.redirectErrorStream(true)
            val env = pb.environment()
            env["HOME"] = workDir.absolutePath
            env.remove("http_proxy")
            env.remove("https_proxy")
            env.remove("HTTP_PROXY")
            env.remove("HTTPS_PROXY")

            return try {
                val proc = pb.start()
                coreProcess = proc
                Thread({
                    try {
                        proc.inputStream.bufferedReader().useLines { lines ->
                            lines.forEach { line -> Log.i(TAG, line) }
                        }
                    } catch (_: Throwable) {
                    }
                }, "miragex-core-log").apply {
                    isDaemon = true
                    start()
                }
                waitForHealthy(8000)
            } catch (e: Throwable) {
                Log.e(TAG, "Failed to start libmiragexcore.so", e)
                false
            }
        }
    }

    fun attachTunFd(context: Context, fd: FileDescriptor): Boolean {
        val sockPath = tunSocketPath(context)
        val deadline = System.currentTimeMillis() + 5000L
        while (System.currentTimeMillis() < deadline) {
            if (File(sockPath).exists()) break
            Thread.sleep(100)
        }
        return try {
            LocalSocket().use { sock ->
                sock.connect(LocalSocketAddress(sockPath, LocalSocketAddress.Namespace.FILESYSTEM))
                sock.soTimeout = 4000
                sock.setFileDescriptorsForSend(arrayOf(fd))
                sock.outputStream.write(byteArrayOf('F'.code.toByte()))
                sock.outputStream.flush()
                val resp = ByteArray(8)
                val n = sock.inputStream.read(resp)
                val ok = n >= 2 && resp[0] == 'O'.code.toByte() && resp[1] == 'K'.code.toByte()
                if (!ok) {
                    Log.e(TAG, "TUN attach rejected by core (n=$n)")
                }
                ok
            }
        } catch (e: Throwable) {
            Log.e(TAG, "Failed to transfer TUN FD over LocalSocket", e)
            false
        }
    }

    fun detachTun(context: Context) {
        val sockPath = tunSocketPath(context)
        if (!File(sockPath).exists()) return
        try {
            LocalSocket().use { sock ->
                sock.connect(LocalSocketAddress(sockPath, LocalSocketAddress.Namespace.FILESYSTEM))
                sock.soTimeout = 2000
                sock.outputStream.write(byteArrayOf('S'.code.toByte()))
                sock.outputStream.flush()
                val resp = ByteArray(8)
                sock.inputStream.read(resp)
            }
        } catch (e: Throwable) {
            Log.w(TAG, "Detach TUN socket notice: ${e.message}")
        }
    }

    private fun waitForHealthy(timeoutMs: Long): Boolean {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (isKernelHealthy()) return true
            Thread.sleep(120)
        }
        return false
    }

    private fun isKernelHealthy(): Boolean {
        return try {
            val conn = URL("http://$CTL_ADDR/version").openConnection() as HttpURLConnection
            conn.connectTimeout = 400
            conn.readTimeout = 400
            conn.requestMethod = "GET"
            val code = conn.responseCode
            conn.disconnect()
            code == 200
        } catch (_: Throwable) {
            false
        }
    }
}
