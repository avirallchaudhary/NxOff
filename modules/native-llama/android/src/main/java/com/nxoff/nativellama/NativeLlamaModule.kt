package com.nxoff.nativellama

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

internal class NativeLlamaCodedException(
  code: String,
  message: String,
  cause: Throwable? = null
) : CodedException(code, message, cause)

class NativeLlamaModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.AppContextLost()

  @OptIn(ExperimentalCoroutinesApi::class)
  private val llamaDispatcher = Dispatchers.IO.limitedParallelism(1)
  private val importScope = CoroutineScope(Dispatchers.IO + SupervisorJob())

  private val stateRef = AtomicReference("uninitialized")
  @Volatile
  private var loadedModelPath: String? = null
  @Volatile
  private var lastErrorCode: String? = null
  @Volatile
  private var lastErrorMessage: String? = null
  @Volatile
  private var lastLoadDurationMs: Long? = null
  @Volatile
  private var lastUnloadDurationMs: Long? = null

  private val importCancelFlag = AtomicBoolean(false)
  private val downloadCancelFlag = AtomicBoolean(false)
  private var pendingImportPromise: Promise? = null

  companion object {
    private const val PICK_GGUF_REQUEST_CODE = 44019
  }

  private fun setState(newState: String, errorCode: String? = null, errorMessage: String? = null) {
    stateRef.set(newState)
    lastErrorCode = errorCode
    lastErrorMessage = errorMessage
    sendEvent(
      "onStatusChange",
      mapOf(
        "state" to newState,
        "modelPath" to loadedModelPath,
        "errorCode" to errorCode,
        "errorMessage" to errorMessage
      )
    )
  }

  private fun parseNativeError(result: String): Nothing {
    val parts = result.split(":", limit = 3)
    val code = parts.getOrNull(1) ?: "INTERNAL_ERROR"
    val msg = parts.getOrNull(2) ?: result
    setState("error", code, msg)
    throw NativeLlamaCodedException(code, msg)
  }

  override fun definition() = ModuleDefinition {
    Name("NxOffNativeLlama")

    Events("onToken", "onStatusChange", "onImportProgress", "onDownloadProgress")

    AsyncFunction("initialize") Coroutine { ->
      withContext(llamaDispatcher) {
        val current = stateRef.get()
        if (current == "idle" || current == "ready" || current == "generating") {
          return@withContext
        }
        setState("initializing")
        try {
          val nativeLibDir = context.applicationInfo.nativeLibraryDir ?: ""
          val rc = LlamaEngineBridge.nativeInit(nativeLibDir)
          if (rc != 0) {
            setState("error", "INIT_FAILED", "nativeInit returned $rc")
            throw NativeLlamaCodedException("INIT_FAILED", "Failed to initialize llama.cpp backend ($rc)")
          }
          setState("idle")
        } catch (e: CodedException) {
          throw e
        } catch (e: Throwable) {
          val msg = e.message ?: "Native initialization failed"
          setState("error", "INIT_FAILED", msg)
          throw NativeLlamaCodedException("INIT_FAILED", msg, e)
        }
      }
    }

    AsyncFunction("loadModel") Coroutine { path: String, options: Map<String, Any?> ->
      withContext(llamaDispatcher) {
        val current = stateRef.get()
        if (current == "uninitialized") {
          throw NativeLlamaCodedException("NOT_INITIALIZED", "Engine must be initialized before loading a model")
        }
        if (current == "generating" || current == "stopping") {
          throw NativeLlamaCodedException("BUSY", "Cannot load a model while generation is active")
        }

        val file = File(path)
        if (!file.exists() || !file.isFile) {
          setState("error", "MODEL_NOT_FOUND", "Model file not found: $path")
          throw NativeLlamaCodedException("MODEL_NOT_FOUND", "Model file does not exist: $path")
        }
        if (!file.canRead()) {
          setState("error", "MODEL_UNREADABLE", "Model file is not readable: $path")
          throw NativeLlamaCodedException("MODEL_UNREADABLE", "Model file is not readable: $path")
        }

        val inspection = GgufInspector.inspect(file)
        if (!inspection.valid) {
          setState("error", "INVALID_GGUF", "Model failed GGUF header validation: $path")
          throw NativeLlamaCodedException("INVALID_GGUF", "File is not a valid GGUF model: $path")
        }

        val nCtx = (options["contextLength"] as? Number)?.toInt() ?: 2048
        val nThreads = (options["threads"] as? Number)?.toInt() ?: 0
        val useMmap = (options["useMmap"] as? Boolean) ?: true

        setState("loading")
        val loadStartNs = System.nanoTime()
        val res = LlamaEngineBridge.nativeLoadModel(path, nCtx, nThreads, useMmap)
        val loadElapsedMs = (System.nanoTime() - loadStartNs) / 1_000_000L
        if (!res.startsWith("OK")) {
          loadedModelPath = null
          parseNativeError(res)
        }

        lastLoadDurationMs = loadElapsedMs
        loadedModelPath = path
        setState("ready")
      }
    }

    AsyncFunction("generate") Coroutine { messages: List<Map<String, Any?>>, options: Map<String, Any?> ->
      withContext(llamaDispatcher) {
        if (stateRef.get() != "ready") {
          throw NativeLlamaCodedException("MODEL_NOT_LOADED", "Engine is not ready (state=${stateRef.get()})")
        }
        if (messages.isEmpty()) {
          throw NativeLlamaCodedException("INVALID_ARGUMENT", "Messages list cannot be empty")
        }

        val roles = messages.map { (it["role"] as? String) ?: "user" }.toTypedArray()
        val contents = messages.map { (it["content"] as? String) ?: "" }.toTypedArray()
        val maxTokens = (options["maxTokens"] as? Number)?.toInt() ?: 512
        val temperature = (options["temperature"] as? Number)?.toFloat() ?: 0.4f
        val topP = (options["topP"] as? Number)?.toFloat() ?: 0.9f
        val topK = (options["topK"] as? Number)?.toInt() ?: 40
        val repeatPenalty = (options["repeatPenalty"] as? Number)?.toFloat() ?: 1.15f
        val enableThinking = (options["enableThinking"] as? Boolean) ?: true
        val stopSeqs = (options["stopSequences"] as? List<*>)
          ?.mapNotNull { it as? String }
          ?.toTypedArray()
          ?: emptyArray()

        setState("generating")
        val fullText = StringBuilder()

        val res = try {
          LlamaEngineBridge.nativeGenerate(
            roles,
            contents,
            maxTokens,
            temperature,
            topP,
            topK,
            repeatPenalty,
            stopSeqs,
            enableThinking,
            object : TokenCallback {
              override fun onToken(token: String) {
                fullText.append(token)
                sendEvent("onToken", mapOf("token" to token))
              }
            }
          )
        } catch (e: Throwable) {
          setState("error", "GENERATION_FAILED", e.message ?: "Generation error")
          throw NativeLlamaCodedException("GENERATION_FAILED", e.message ?: "Generation error", e)
        }

        if (!res.startsWith("OK:")) {
          parseNativeError(res)
        }

        setState("ready")
        val parts = res.split(":")
        val tokensGenerated = parts.getOrNull(1)?.toIntOrNull() ?: 0
        val promptTokens = parts.getOrNull(2)?.toIntOrNull() ?: 0
        val durationMs = parts.getOrNull(3)?.toLongOrNull() ?: 0L
        val finishReason = parts.getOrNull(4) ?: "stop"
        val ttftMs = parts.getOrNull(5)?.toLongOrNull() ?: 0L
        val tps = if (durationMs > 0) (tokensGenerated * 1000.0) / durationMs else 0.0

        mapOf(
          "text" to fullText.toString(),
          "tokensGenerated" to tokensGenerated,
          "promptTokens" to promptTokens,
          "durationMs" to durationMs,
          "timeToFirstTokenMs" to ttftMs,
          "tokensPerSecond" to tps,
          "stoppedByUser" to (finishReason == "cancelled"),
          "finishReason" to finishReason
        )
      }
    }

    AsyncFunction("stopGeneration") Coroutine { ->
      if (stateRef.get() == "generating") {
        setState("stopping")
      }
      LlamaEngineBridge.nativeRequestStop()
    }

    AsyncFunction("unloadModel") Coroutine { ->
      if (stateRef.get() == "generating") {
        setState("stopping")
      }
      LlamaEngineBridge.nativeRequestStop()
      withContext(llamaDispatcher) {
        val current = stateRef.get()
        if (current == "uninitialized" || current == "idle") {
          return@withContext
        }
        setState("unloading")
        val unloadStartNs = System.nanoTime()
        LlamaEngineBridge.nativeUnloadModel()
        lastUnloadDurationMs = (System.nanoTime() - unloadStartNs) / 1_000_000L
        loadedModelPath = null
        setState("idle")
      }
    }

    AsyncFunction("getStatus") Coroutine { ->
      mapOf(
        "state" to stateRef.get(),
        "modelPath" to loadedModelPath,
        "errorCode" to lastErrorCode,
        "errorMessage" to lastErrorMessage,
        "lastLoadDurationMs" to lastLoadDurationMs,
        "lastUnloadDurationMs" to lastUnloadDurationMs
      )
    }

    AsyncFunction("getSystemInfo") Coroutine { ->
      withContext(llamaDispatcher) {
        LlamaEngineBridge.nativeSystemInfo()
      }
    }

    AsyncFunction("getDeviceCapabilities") Coroutine { ->
      withContext(Dispatchers.IO) {
        DeviceCapabilityProvider.collect(context)
      }
    }

    AsyncFunction("importGgufModel") { promise: Promise ->
      if (pendingImportPromise != null) {
        promise.reject("BUSY", "Another model import is already in progress", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("UNAVAILABLE", "No active Android activity available for document picker", null)
        return@AsyncFunction
      }

      pendingImportPromise = promise
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "*/*"
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.startActivityForResult(intent, PICK_GGUF_REQUEST_CODE)
    }

    AsyncFunction("cancelModelImport") Coroutine { ->
      importCancelFlag.set(true)
    }

    AsyncFunction("listImportedModels") Coroutine { ->
      withContext(Dispatchers.IO) {
        GgufModelManager.listModels(context)
      }
    }

    AsyncFunction("deleteImportedModel") Coroutine { filenameOrPath: String ->
      withContext(Dispatchers.IO) {
        if (loadedModelPath != null && (loadedModelPath == filenameOrPath || File(loadedModelPath!!).name == filenameOrPath)) {
          throw NativeLlamaCodedException("BUSY", "Cannot delete a currently loaded model; unload it first")
        }
        GgufModelManager.deleteModel(context, filenameOrPath)
      }
    }

    AsyncFunction("validateGgufFile") Coroutine { path: String ->
      withContext(Dispatchers.IO) {
        GgufInspector.inspect(File(path)).toMap()
      }
    }

    AsyncFunction("downloadModel") Coroutine { modelId: String, url: String, filename: String, expectedSha256: String? ->
      withContext(Dispatchers.IO) {
        ModelDownloader.download(
          context = context,
          modelId = modelId,
          downloadUrl = url,
          filename = filename,
          expectedSha256 = expectedSha256,
          cancelFlag = downloadCancelFlag
        ) { id, bytesDownloaded, totalBytes ->
          val progress = if (totalBytes > 0L) (bytesDownloaded.toDouble() / totalBytes.toDouble()).coerceIn(0.0, 1.0) else -1.0
          sendEvent(
            "onDownloadProgress",
            mapOf(
              "modelId" to id,
              "bytesDownloaded" to bytesDownloaded.toDouble(),
              "totalBytes" to totalBytes.toDouble(),
              "progress" to progress
            )
          )
        }
      }
    }

    AsyncFunction("cancelModelDownload") Coroutine { ->
      downloadCancelFlag.set(true)
    }

    AsyncFunction("copyToClipboard") Coroutine { text: String ->
      val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      cm.setPrimaryClip(ClipData.newPlainText("NxOff", text))
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != PICK_GGUF_REQUEST_CODE) return@OnActivityResult
      val promise = pendingImportPromise ?: return@OnActivityResult
      pendingImportPromise = null

      if (payload.resultCode != Activity.RESULT_OK || payload.data?.data == null) {
        promise.reject("IMPORT_CANCELLED", "Model selection was cancelled", null)
        return@OnActivityResult
      }

      val uri = payload.data!!.data!!
      importScope.launch {
        try {
          val imported = GgufModelManager.importFromUri(context, uri, importCancelFlag) { name, bytesCopied, totalBytes ->
            val progress = if (totalBytes > 0L) (bytesCopied.toDouble() / totalBytes.toDouble()).coerceIn(0.0, 1.0) else -1.0
            sendEvent(
              "onImportProgress",
              mapOf(
                "filename" to name,
                "bytesCopied" to bytesCopied.toDouble(),
                "totalBytes" to totalBytes.toDouble(),
                "progress" to progress
              )
            )
          }
          promise.resolve(imported)
        } catch (e: NativeLlamaCodedException) {
          promise.reject(e.code, e.message, e)
        } catch (e: Throwable) {
          promise.reject("IMPORT_FAILED", e.message ?: "Model import failed", e)
        }
      }
    }

    OnActivityEntersBackground {
      if (stateRef.get() == "generating") {
        LlamaEngineBridge.nativeRequestStop()
      }
    }

    OnDestroy {
      importCancelFlag.set(true)
      LlamaEngineBridge.nativeShutdown()
      loadedModelPath = null
      stateRef.set("uninitialized")
    }
  }
}
