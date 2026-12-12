package com.nxoff.nativellama

import java.io.EOFException
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder

internal data class GgufInspectionResult(
  val valid: Boolean,
  val version: Int,
  val tensorCount: Long,
  val kvCount: Long,
  val architecture: String?,
  val modelName: String?,
  val fileType: Int?,
  val contextLength: Int?
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "valid" to valid,
    "version" to version,
    "tensorCount" to tensorCount.toDouble(),
    "kvCount" to kvCount.toDouble(),
    "architecture" to architecture,
    "modelName" to modelName,
    "fileType" to fileType,
    "contextLength" to contextLength
  )
}

internal object GgufInspector {
  private const val GGUF_MAGIC_LE = 0x46554747 // "GGUF"
  private const val MAX_STRING_BYTES = 1024 * 1024 // 1 MiB safety cap
  private const val MAX_ARRAY_SKIP = 100_000L

  fun inspect(file: File): GgufInspectionResult {
    if (!file.exists() || !file.isFile || !file.canRead() || file.length() < 24L) {
      return GgufInspectionResult(false, 0, 0L, 0L, null, null, null, null)
    }

    return try {
      RandomAccessFile(file, "r").use { raf ->
        val magic = readIntLE(raf)
        if (magic != GGUF_MAGIC_LE) {
          return GgufInspectionResult(false, 0, 0L, 0L, null, null, null, null)
        }

        val version = readIntLE(raf)
        if (version !in 2..3) {
          return GgufInspectionResult(false, version, 0L, 0L, null, null, null, null)
        }

        val tensorCount = readLongLE(raf)
        val kvCount = readLongLE(raf)
        if (tensorCount <= 0L || kvCount < 0L || kvCount > 100_000L) {
          return GgufInspectionResult(false, version, tensorCount, kvCount, null, null, null, null)
        }

        var architecture: String? = null
        var modelName: String? = null
        var fileType: Int? = null
        var contextLength: Int? = null

        val maxScan = minOf(kvCount, 256L)
        for (i in 0L until maxScan) {
          val key = readGgufString(raf)
          val valueType = readIntLE(raf)

          when {
            key == "general.architecture" && valueType == 8 -> {
              architecture = readGgufString(raf)
            }
            key == "general.name" && valueType == 8 -> {
              modelName = readGgufString(raf)
            }
            key == "general.file_type" && (valueType == 4 || valueType == 5) -> {
              fileType = readIntLE(raf)
            }
            key.endsWith(".context_length") && (valueType == 4 || valueType == 5) -> {
              contextLength = readIntLE(raf)
            }
            else -> {
              if (!skipGgufValue(raf, valueType)) break
            }
          }
        }

        GgufInspectionResult(
          valid = true,
          version = version,
          tensorCount = tensorCount,
          kvCount = kvCount,
          architecture = architecture,
          modelName = modelName,
          fileType = fileType,
          contextLength = contextLength
        )
      }
    } catch (_: Throwable) {
      GgufInspectionResult(false, 0, 0L, 0L, null, null, null, null)
    }
  }

  private fun readIntLE(raf: RandomAccessFile): Int {
    val buf = ByteArray(4)
    if (raf.read(buf) != 4) throw EOFException()
    return ByteBuffer.wrap(buf).order(ByteOrder.LITTLE_ENDIAN).int
  }

  private fun readLongLE(raf: RandomAccessFile): Long {
    val buf = ByteArray(8)
    if (raf.read(buf) != 8) throw EOFException()
    return ByteBuffer.wrap(buf).order(ByteOrder.LITTLE_ENDIAN).long
  }

  private fun readGgufString(raf: RandomAccessFile): String {
    val len = readLongLE(raf)
    if (len < 0L || len > MAX_STRING_BYTES) {
      throw IllegalStateException("Invalid GGUF string length: $len")
    }
    val bytes = ByteArray(len.toInt())
    raf.readFully(bytes)
    return String(bytes, Charsets.UTF_8)
  }

  private fun skipGgufValue(raf: RandomAccessFile, type: Int): Boolean {
    when (type) {
      0, 1, 7 -> raf.seek(raf.filePointer + 1L) // uint8, int8, bool
      2, 3 -> raf.seek(raf.filePointer + 2L) // uint16, int16
      4, 5, 6 -> raf.seek(raf.filePointer + 4L) // uint32, int32, float32
      8 -> { readGgufString(raf) } // string
      9 -> {
        val elemType = readIntLE(raf)
        val count = readLongLE(raf)
        if (count < 0L || count > MAX_ARRAY_SKIP) return false
        for (j in 0L until count) {
          if (!skipGgufValue(raf, elemType)) return false
        }
      }
      10, 11, 12 -> raf.seek(raf.filePointer + 8L) // uint64, int64, float64
      else -> return false
    }
    return true
  }
}
