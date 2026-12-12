# NxOff Native Engine Architecture (`@nxoff/native-llama`)

## 1. Overview

`modules/native-llama` is an Expo native module (`NxOffNativeLlama`) that bridges React Native / TypeScript to the pinned `llama.cpp` C++ inference engine (`native/llama.cpp` @ `72a780e6a6b5e64aee96379f67765760003d7948`) on Android (`arm64-v8a`).

## 2. Layer Responsibilities

### TypeScript Layer (`modules/native-llama/src/`)
- `types.ts`: Public contract (`LocalAIEngine`, `ModelOptions`, `GenerationOptions`, `ChatMessage`, `GenerationResult`, `EngineStatus`, `NativeLlamaError`, `EngineErrorCode`).
- `NativeLlamaModule.ts`: Lazy singleton binding via `requireNativeModule('NxOffNativeLlama')`.
- `index.ts`: Input validation, concurrent generation guard (`BUSY`), typed error mapping, and `onToken` event listener lifecycle cleanup in `finally`.

### Kotlin Expo Module (`modules/native-llama/android/src/main/java/com/nxoff/nativellama/`)
- `NativeLlamaModule.kt`: Implements Expo `ModuleDefinition` with `AsyncFunction`s (`initialize`, `loadModel`, `generate`, `stopGeneration`, `unloadModel`, `getStatus`, `getSystemInfo`, `getDeviceCapabilities`, `importGgufModel`, `cancelModelImport`, `listImportedModels`, `deleteImportedModel`, `validateGgufFile`) and events (`onToken`, `onStatusChange`, `onImportProgress`).
- `DeviceCapabilityProvider.kt`: Queries `ActivityManager.MemoryInfo` (physical `totalMem`, `availMem`, `lowMemory`, `memoryClass`), `StatFs` internal storage, `Build.SUPPORTED_ABIS`, CPU core count, Android version/API, and `/proc/cpuinfo` features.
- `GgufInspector.kt`: Validates GGUF v2/v3 magic (`0x46554747`), tensor/KV counts, and extracts `general.architecture`, `general.name`, `general.file_type`, and `*.context_length`.
- `GgufModelManager.kt`: Implements Android SAF (`ACTION_OPEN_DOCUMENT`) import with sanitized filenames, duplicate checks, `StatFs` storage checks (`fileSize + 256 MiB`), `.gguf.part` streaming copy with cancellation, size verification, GGUF header validation, and app-private storage (`filesDir/models/`) management.
- Serializes all mutating JNI calls on `Dispatchers.IO.limitedParallelism(1)` so `llama_model` and `llama_context` are never accessed concurrently.
- `stopGeneration()` flips the native `std::atomic<bool>` immediately without waiting on the serialized dispatcher queue.
- Hooks `OnActivityEntersBackground` (cancels active generation) and `OnDestroy` (shuts down native session).
- `LlamaEngineBridge.kt`: Loads `libnxoff_llama.so` and declares `external fun` JNI bindings.

### C++ JNI Bridge (`modules/native-llama/android/src/main/cpp/`)
- `nxoff_llama_jni.cpp` / `nxoff_llama_jni.h`:
  - `NxOffSession`: Owns `llama_model *`, `llama_context *`, `common_chat_templates_ptr`, `std::mutex`, `std::atomic<bool> backend_initialized`, and `std::atomic<bool> cancel_requested`.
  - **Backend init (`nativeInit`):** Sets Android log callback, calls `ggml_backend_load_all_from_path(native_lib_dir)` for dynamic CPU backend variants, and calls `llama_backend_init()` once.
  - **Model loading (`nativeLoadModel`):** Releases any prior model, calls `llama_model_load_from_file`, clamps `n_ctx` to `llama_model_n_ctx_train`, configures `llama_context_default_params()`, registers `abort_callback`, and initializes `common_chat_templates_init`.
  - **Generation (`nativeGenerate`):** Formats messages via `common_chat_templates_apply` (with `use_jinja = true`, fallback to `false`), clears KV cache via `llama_memory_clear`, tokenizes via `common_tokenize`, prefills in batches using `llama_process(..., LLAMA_PROCESS_TYPE_DECODE, ...)`, samples with `common_sampler_sample`, checks `llama_vocab_is_eog` and `stopSequences`, and buffers partial UTF-8 bytes before invoking `TokenCallback.onToken`.
  - **Cancellation & Unload:** `nativeRequestStop()` sets `cancel_requested = true`, aborting both prefill (`abort_callback`) and decode loops; `nativeUnloadModel()` acquires the session mutex and frees `llama_context`, `llama_model`, and chat templates.

## 3. Known Limitations (Phase 1)
- Supports `arm64-v8a` CPU inference only (Vulkan/GPU deferred).
- Stateless full-prompt KV re-evaluation per `generate(messages, ...)` call (incremental multi-turn KV reuse can be added later if needed).
- Requires `android:extractNativeLibs="true"` in the app manifest when `GGML_BACKEND_DL=ON` is enabled so `dlopen` can load `libggml-cpu-*.so` from `nativeLibraryDir`.
