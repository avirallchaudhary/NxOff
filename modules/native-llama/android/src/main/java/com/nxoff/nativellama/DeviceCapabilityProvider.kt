package com.nxoff.nativellama

import android.app.ActivityManager
import android.app.usage.StorageStatsManager
import android.content.Context
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.os.StatFs
import android.os.storage.StorageManager
import java.io.File

internal object DeviceCapabilityProvider {
  fun collect(context: Context): Map<String, Any> {
    val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val memInfo = ActivityManager.MemoryInfo()
    activityManager.getMemoryInfo(memInfo)

    // Conservative app-private writable space for safe pre-flight download checks
    val appStatFs = StatFs(context.filesDir.absolutePath)
    val appAvailStorage = appStatFs.availableBytes
    val appTotalStorage = appStatFs.totalBytes

    // System-reported internal storage (matches Android Settings > Storage / About Phone)
    val (sysTotalStorage, sysFreeStorage) = readSystemStorageBytes(context, appTotalStorage, appAvailStorage)

    val (socManufacturer, socModel) = readSocInfo()
    val cpuFeatures = readCpuFeatures()
    val thermalStatus = readThermalStatus(context)

    return mapOf(
      // ActivityManager.MemoryInfo.totalMem reports physical RAM (excluding swap/RAM Boost).
      "totalPhysicalRamBytes" to memInfo.totalMem.toDouble(),
      "availableRamBytes" to memInfo.availMem.toDouble(),
      "memoryClassMb" to activityManager.memoryClass,
      "largeMemoryClassMb" to activityManager.largeMemoryClass,
      "lowMemory" to memInfo.lowMemory,
      "availableInternalStorageBytes" to appAvailStorage.toDouble(),
      "totalInternalStorageBytes" to appTotalStorage.toDouble(),
      "storageTotalBytes" to sysTotalStorage.toDouble(),
      "storageFreeBytes" to sysFreeStorage.toDouble(),
      "cpuArchitecture" to (System.getProperty("os.arch") ?: "unknown"),
      "supportedAbis" to Build.SUPPORTED_ABIS.toList(),
      "supported64BitAbis" to Build.SUPPORTED_64_BIT_ABIS.toList(),
      "cpuCoreCount" to Runtime.getRuntime().availableProcessors(),
      "androidVersion" to (Build.VERSION.RELEASE ?: "unknown"),
      "apiLevel" to Build.VERSION.SDK_INT,
      "manufacturer" to (Build.MANUFACTURER ?: "unknown"),
      "model" to (Build.MODEL ?: "unknown"),
      "socModel" to socModel,
      "socManufacturer" to socManufacturer,
      "cpuFeatures" to cpuFeatures,
      "thermalStatus" to thermalStatus
    )
  }

  private fun readSystemStorageBytes(
    context: Context,
    fallbackTotal: Long,
    fallbackFree: Long
  ): Pair<Long, Long> {
    return try {
      val statsManager = context.getSystemService(Context.STORAGE_STATS_SERVICE) as? StorageStatsManager
      if (statsManager != null) {
        val total = statsManager.getTotalBytes(StorageManager.UUID_DEFAULT)
        val free = statsManager.getFreeBytes(StorageManager.UUID_DEFAULT)
        if (total > 0L && free >= 0L) {
          return Pair(total, free)
        }
      }
      val dataStat = StatFs(Environment.getDataDirectory().absolutePath)
      Pair(dataStat.totalBytes, dataStat.freeBytes)
    } catch (_: Throwable) {
      Pair(fallbackTotal, fallbackFree)
    }
  }

  private fun readThermalStatus(context: Context): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      return "unavailable"
    }
    return try {
      val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        ?: return "unavailable"
      when (powerManager.currentThermalStatus) {
        PowerManager.THERMAL_STATUS_NONE -> "nominal"
        PowerManager.THERMAL_STATUS_LIGHT -> "light"
        PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
        PowerManager.THERMAL_STATUS_SEVERE -> "severe"
        PowerManager.THERMAL_STATUS_CRITICAL,
        PowerManager.THERMAL_STATUS_EMERGENCY,
        PowerManager.THERMAL_STATUS_SHUTDOWN -> "critical"
        else -> "unavailable"
      }
    } catch (_: Throwable) {
      "unavailable"
    }
  }

  private fun readSocInfo(): Pair<String, String> {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val mfg = Build.SOC_MANUFACTURER.takeIf { !it.isNullOrBlank() && it != Build.UNKNOWN } ?: "Unavailable"
      val model = Build.SOC_MODEL.takeIf { !it.isNullOrBlank() && it != Build.UNKNOWN } ?: "Unavailable"
      return Pair(mfg, model)
    }
    return Pair("Unavailable", "Unavailable")
  }

  private fun readCpuFeatures(): List<String> {
    return try {
      val cpuInfo = File("/proc/cpuinfo")
      if (!cpuInfo.canRead()) return emptyList()
      val line = cpuInfo.useLines { lines ->
        lines.firstOrNull { it.startsWith("Features", ignoreCase = true) }
      } ?: return emptyList()
      line.substringAfter(":", "")
        .trim()
        .split(Regex("\\s+"))
        .filter { it.isNotBlank() }
        .distinct()
    } catch (_: Throwable) {
      emptyList()
    }
  }
}
