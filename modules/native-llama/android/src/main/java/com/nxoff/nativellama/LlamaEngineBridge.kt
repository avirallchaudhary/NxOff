package com.nxoff.nativellama

internal interface TokenCallback {
  fun onToken(token: String)
}

internal object LlamaEngineBridge {
  init {
    System.loadLibrary("nxoff_llama")
  }

  external fun nativeInit(nativeLibDir: String): Int

  external fun nativeLoadModel(
    modelPath: String,
    nCtx: Int,
    nThreads: Int,
    useMmap: Boolean
  ): String

  external fun nativeGenerate(
    roles: Array<String>,
    contents: Array<String>,
    maxTokens: Int,
    temperature: Float,
    topP: Float,
    topK: Int,
    repeatPenalty: Float,
    stopSequences: Array<String>,
    enableThinking: Boolean,
    callback: TokenCallback
  ): String

  external fun nativeRequestStop()

  external fun nativeUnloadModel()

  external fun nativeShutdown()

  external fun nativeSystemInfo(): String
}
