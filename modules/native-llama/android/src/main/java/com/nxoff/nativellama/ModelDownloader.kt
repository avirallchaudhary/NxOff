package com.nxoff.nativellama

import android.content.Context
import android.os.StatFs
import java.io.File
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean

internal object ModelDownloader {
  private const val BUFFER_SIZE = 256 * 1024
  private const val STORAGE_SAFETY_MARGIN_BYTES = 256L * 1024L * 1024L
  private const val MAX_REDIRECTS = 5

  fun download(
    context: Context,
    modelId: String,
    downloadUrl: String,
    filename: String,
    expectedSha256: String?,
    cancelFlag: AtomicBoolean,
    onProgress: (modelId: String, bytesDownloaded: Long, totalBytes: Long) -> Unit
  ): Map<String, Any> {
    cancelFlag.set(false)
    val safeName = GgufModelManager.sanitizeFilename(filename)
    val dir = GgufModelManager.modelsDir(context)
    val finalFile = File(dir, safeName)
    if (finalFile.exists()) {
      val inspection = GgufInspector.inspect(finalFile)
      if (inspection.valid) {
        return mapOf(
          "id" to finalFile.nameWithoutExtension,
          "filename" to finalFile.name,
          "path" to finalFile.absolutePath,
          "sizeBytes" to finalFile.length().toDouble(),
          "importedAt" to finalFile.lastModified().toDouble(),
          "metadata" to inspection.toMap()
        )
      }
      finalFile.delete()
    }

    val partFile = File(dir, "$safeName.part")
    var existingBytes = if (partFile.exists()) partFile.length() else 0L

    var conn: HttpURLConnection? = null
    try {
      conn = openConnectionWithRedirects(downloadUrl, existingBytes)
      val responseCode = conn.responseCode

      // If server doesn't support Range or range is invalid, restart from 0
      if (existingBytes > 0L && responseCode != HttpURLConnection.HTTP_PARTIAL) {
        conn.disconnect()
        partFile.delete()
        existingBytes = 0L
        conn = openConnectionWithRedirects(downloadUrl, 0L)
      }

      val code = conn.responseCode
      if (code !in 200..299) {
        throw NativeLlamaCodedException("DOWNLOAD_FAILED", "Download failed (HTTP $code)")
      }

      val contentLength = conn.contentLengthLong
      val totalBytes = if (contentLength > 0L) existingBytes + contentLength else -1L

      if (totalBytes > 0L) {
        val remaining = totalBytes - existingBytes
        val stat = StatFs(dir.absolutePath)
        if (stat.availableBytes < remaining + STORAGE_SAFETY_MARGIN_BYTES) {
          throw NativeLlamaCodedException(
            "INSUFFICIENT_STORAGE",
            "Not enough free storage on device to download $safeName"
          )
        }
      }

      var downloaded = existingBytes
      var lastReported = downloaded
      onProgress(modelId, downloaded, totalBytes)

      conn.inputStream.use { input ->
        RandomAccessFile(partFile, "rw").use { raf ->
          raf.seek(existingBytes)
          val buffer = ByteArray(BUFFER_SIZE)
          while (true) {
            if (cancelFlag.get()) {
              throw NativeLlamaCodedException("DOWNLOAD_CANCELLED", "Download cancelled")
            }
            val read = input.read(buffer)
            if (read <= 0) break
            raf.write(buffer, 0, read)
            downloaded += read
            if (downloaded - lastReported >= 512L * 1024L || (totalBytes > 0L && downloaded >= totalBytes)) {
              lastReported = downloaded
              onProgress(modelId, downloaded, totalBytes)
            }
          }
          raf.fd.sync()
        }
      }

      if (totalBytes > 0L && partFile.length() != totalBytes) {
        throw NativeLlamaCodedException("SIZE_MISMATCH", "Downloaded file is incomplete")
      }

      if (!expectedSha256.isNullOrBlank()) {
        val actualSha = computeSha256(partFile)
        if (!actualSha.equals(expectedSha256.trim(), ignoreCase = true)) {
          partFile.delete()
          throw NativeLlamaCodedException("CHECKSUM_MISMATCH", "Downloaded file failed SHA-256 verification")
        }
      }

      val inspection = GgufInspector.inspect(partFile)
      if (!inspection.valid) {
        partFile.delete()
        throw NativeLlamaCodedException("INVALID_GGUF", "Downloaded file is not a valid GGUF model")
      }

      if (!partFile.renameTo(finalFile)) {
        throw NativeLlamaCodedException("INTERNAL_ERROR", "Failed to save verified model file")
      }

      onProgress(modelId, finalFile.length(), finalFile.length())
      return mapOf(
        "id" to finalFile.nameWithoutExtension,
        "filename" to finalFile.name,
        "path" to finalFile.absolutePath,
        "sizeBytes" to finalFile.length().toDouble(),
        "importedAt" to finalFile.lastModified().toDouble(),
        "metadata" to inspection.toMap()
      )
    } catch (e: NativeLlamaCodedException) {
      throw e
    } catch (e: Throwable) {
      throw NativeLlamaCodedException("DOWNLOAD_FAILED", e.message ?: "Network error during download", e)
    } finally {
      conn?.disconnect()
    }
  }

  private fun openConnectionWithRedirects(urlStr: String, rangeStart: Long): HttpURLConnection {
    var currentUrl = urlStr
    for (i in 0 until MAX_REDIRECTS) {
      val url = URL(currentUrl)
      val conn = (url.openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        connectTimeout = 15_000
        readTimeout = 30_000
        requestMethod = "GET"
        if (rangeStart > 0L) {
          setRequestProperty("Range", "bytes=$rangeStart-")
        }
      }
      val code = conn.responseCode
      if (code in 300..399) {
        val location = conn.getHeaderField("Location")
        conn.disconnect()
        if (location.isNullOrBlank()) {
          throw NativeLlamaCodedException("DOWNLOAD_FAILED", "Redirect missing Location header")
        }
        currentUrl = URL(url, location).toString()
      } else {
        return conn
      }
    }
    throw NativeLlamaCodedException("DOWNLOAD_FAILED", "Too many HTTP redirects")
  }

  private fun computeSha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buf = ByteArray(BUFFER_SIZE)
      while (true) {
        val read = input.read(buf)
        if (read <= 0) break
        digest.update(buf, 0, read)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }
}
