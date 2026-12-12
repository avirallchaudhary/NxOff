package com.nxoff.nativellama

import android.content.Context
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.atomic.AtomicBoolean

internal object GgufModelManager {
  private const val BUFFER_SIZE = 256 * 1024
  private const val STORAGE_SAFETY_MARGIN_BYTES = 256L * 1024L * 1024L

  fun modelsDir(context: Context): File {
    val dir = File(context.filesDir, "models")
    if (!dir.exists()) {
      dir.mkdirs()
    }
    return dir
  }

  fun sanitizeFilename(rawName: String?): String {
    val base = (rawName ?: "model.gguf")
      .substringAfterLast('/')
      .substringAfterLast('\\')
      .replace(Regex("[^A-Za-z0-9._-]"), "_")
      .replace(Regex("\\.{2,}"), ".")
      .trim('.')
    val safeBase = if (base.isBlank()) "model.gguf" else base
    return if (safeBase.endsWith(".gguf", ignoreCase = true)) {
      safeBase
    } else {
      "$safeBase.gguf"
    }
  }

  fun importFromUri(
    context: Context,
    uri: Uri,
    cancelFlag: AtomicBoolean,
    onProgress: (filename: String, bytesCopied: Long, totalBytes: Long) -> Unit
  ): Map<String, Any> {
    cancelFlag.set(false)

    val resolver = context.contentResolver
    var displayName: String? = null
    var sourceSize = -1L

    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
        if (nameIdx >= 0) displayName = cursor.getString(nameIdx)
        if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) sourceSize = cursor.getLong(sizeIdx)
      }
    }

    if (displayName != null && !displayName!!.endsWith(".gguf", ignoreCase = true)) {
      throw NativeLlamaCodedException("INVALID_GGUF", "Selected file is not a .gguf model: $displayName")
    }

    val safeFilename = sanitizeFilename(displayName)
    val dir = modelsDir(context)
    val finalFile = File(dir, safeFilename)

    if (finalFile.exists()) {
      throw NativeLlamaCodedException("DUPLICATE_MODEL", "Model already imported: $safeFilename")
    }

    if (sourceSize > 0L) {
      val stat = StatFs(dir.absolutePath)
      val required = sourceSize + STORAGE_SAFETY_MARGIN_BYTES
      if (stat.availableBytes < required) {
        throw NativeLlamaCodedException(
          "INSUFFICIENT_STORAGE",
          "Insufficient internal storage for $safeFilename (need ${required / (1024 * 1024)} MiB free)"
        )
      }
    }

    val partFile = File(dir, "$safeFilename.part")
    if (partFile.exists()) {
      partFile.delete()
    }

    var totalCopied = 0L
    try {
      val input = resolver.openInputStream(uri)
        ?: throw NativeLlamaCodedException("MODEL_UNREADABLE", "Cannot open selected GGUF URI")

      input.use { stream ->
        FileOutputStream(partFile).use { out ->
          val buffer = ByteArray(BUFFER_SIZE)
          var lastReported = 0L
          while (true) {
            if (cancelFlag.get()) {
              throw NativeLlamaCodedException("IMPORT_CANCELLED", "Model import was cancelled")
            }
            val read = stream.read(buffer)
            if (read <= 0) break
            out.write(buffer, 0, read)
            totalCopied += read
            if (totalCopied - lastReported >= 2L * 1024L * 1024L || (sourceSize > 0L && totalCopied >= sourceSize)) {
              lastReported = totalCopied
              onProgress(safeFilename, totalCopied, sourceSize)
            }
          }
          out.fd.sync()
        }
      }

      if (sourceSize > 0L && partFile.length() != sourceSize) {
        throw NativeLlamaCodedException(
          "SIZE_MISMATCH",
          "Copied size (${partFile.length()}) does not match source size ($sourceSize)"
        )
      }

      val inspection = GgufInspector.inspect(partFile)
      if (!inspection.valid) {
        throw NativeLlamaCodedException("INVALID_GGUF", "File failed GGUF header validation: $safeFilename")
      }

      if (!partFile.renameTo(finalFile)) {
        throw NativeLlamaCodedException("INTERNAL_ERROR", "Failed to finalize imported model file")
      }

      onProgress(safeFilename, totalCopied, totalCopied)
      return toImportedModelMap(finalFile, inspection)
    } catch (e: Throwable) {
      partFile.delete()
      if (e is NativeLlamaCodedException) throw e
      throw NativeLlamaCodedException("IMPORT_FAILED", e.message ?: "Model import failed", e)
    }
  }

  fun listModels(context: Context): List<Map<String, Any>> {
    val dir = modelsDir(context)
    val files = dir.listFiles { f -> f.isFile && f.name.endsWith(".gguf", ignoreCase = true) }
      ?: return emptyList()
    return files
      .sortedByDescending { it.lastModified() }
      .map { file ->
        val inspection = GgufInspector.inspect(file)
        toImportedModelMap(file, inspection)
      }
  }

  fun deleteModel(context: Context, filenameOrPath: String): Boolean {
    val dir = modelsDir(context).canonicalFile
    val candidate = File(filenameOrPath)
    val target = if (candidate.isAbsolute) candidate.canonicalFile else File(dir, sanitizeFilename(filenameOrPath)).canonicalFile
    if (target.parentFile != dir) {
      throw NativeLlamaCodedException("INVALID_ARGUMENT", "Refusing to delete file outside app-private models directory")
    }
    return if (target.exists() && target.isFile) target.delete() else false
  }

  private fun toImportedModelMap(file: File, inspection: GgufInspectionResult): Map<String, Any> {
    return mapOf(
      "id" to file.nameWithoutExtension,
      "filename" to file.name,
      "path" to file.absolutePath,
      "sizeBytes" to file.length().toDouble(),
      "importedAt" to file.lastModified().toDouble(),
      "metadata" to inspection.toMap()
    )
  }
}
