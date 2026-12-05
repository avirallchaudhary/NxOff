# NxOff System Architecture

## 1. Overview

NxOff is an Android-first, offline-first AI chat application built on a `pnpm` monorepo with Expo, React Native, TypeScript, Kotlin, JNI, and `llama.cpp`. After a user downloads a GGUF model onto their device, all inference, prompt formatting, chat persistence, and preference storage run 100% locally with no mandatory backend, login, or cloud API.

```text
+-------------------------------------------------------------------+
| React Native + Expo UI (apps/mobile)                              |
|  - Screens, Light/Dark Themes, Streaming Chat View                |
+-------------------------------------------------------------------+
| Workspace Packages (packages/*)                                   |
|  - @nxoff/ai-core         (Session & prompt orchestration)        |
|  - @nxoff/model-manager   (Catalogue, resumable download, SHA256) |
|  - @nxoff/database        (SQLite chat history & preferences)     |
|  - @nxoff/device-manager  (RAM, CPU, storage, thermal/memory)     |
|  - @nxoff/design-system   (Shared UI tokens & components)         |
|  - @nxoff/shared-types    (Model, chat, device TS contracts)      |
+-------------------------------------------------------------------+
| Expo Native Module (modules/native-llama)                         |
|  - Kotlin: AsyncFunction API, EventEmitter, single-thread runner  |
|  - C++ JNI: Session struct, abort_callback, UTF-8 token buffer    |
+-------------------------------------------------------------------+
| Inference Engine (native/llama.cpp @ pinned commit 72a780e6a)     |
|  - ggml CPU backend (arm64-v8a, KleidiAI, OpenMP)                 |
+-------------------------------------------------------------------+
```

## 2. React Native Layer (`apps/mobile`)

- **Framework:** Expo SDK `~58.1.1`, React `19.3.0`, React Native `0.88.1`, TypeScript `~6.0.3`.
- **Native Generation:** Uses Expo Continuous Native Generation (`expo prebuild`) with config plugins to manage Android manifest flags (such as `android:extractNativeLibs="true"` when dynamic GGML backends are enabled) and ABI filters (`arm64-v8a`).
- **Theming:** Supports Light and Dark themes via `@nxoff/design-system`.
- **Bridge Efficiency:** Token streaming updates from native are batched/throttled in JS so high-speed token generation does not saturate the React Native renderer.

## 3. Native Kotlin / JNI / C++ Bridge (`modules/native-llama`)

- **Kotlin Expo Module:** Exposes `AsyncFunction` methods (`loadModel`, `unloadModel`, `startGeneration`, `cancelGeneration`, `getSystemInfo`) and emits streaming events (`onToken`, `onComplete`, `onError`) via `expo-modules-core`.
- **Thread Serialization:** All JNI calls that touch `llama_model`, `llama_context`, or `llama_sampler` are serialized onto a dedicated single-threaded dispatcher (`Dispatchers.IO.limitedParallelism(1)`).
- **C++ JNI Bridge (`nxoff_llama_jni.cpp`):**
  - Encapsulates model, context, batch, sampler, and chat template state inside an explicit C++ `Session` struct with deterministic RAII cleanup.
  - Avoids `@FastNative` on blocking inference calls so ART safepoints and GC are never stalled.
  - Registers a `llama_context_params` abort callback backed by `std::atomic<bool>` so cancellation interrupts both prompt prefill and token generation immediately.
  - Buffers partial multi-byte UTF-8 sequences before emitting strings across JNI.

## 4. `llama.cpp` Inference Layer (`native/llama.cpp`)

- **Pinned Submodule:** Upstream `ggml-org/llama.cpp` pinned at commit `72a780e6a6b5e64aee96379f67765760003d7948`.
- **Target ABI:** `arm64-v8a` (64-bit ARM).
- **CPU Optimizations:** Built with `GGML_NATIVE=OFF`, `GGML_LLAMAFILE=OFF`, `LLAMA_OPENSSL=OFF`, `GGML_CPU_KLEIDIAI=ON` (Arm KleidiAI kernels), and `GGML_CPU_ALL_VARIANTS=ON` with `GGML_BACKEND_DL=ON` (runtime CPU feature detection).
- **GPU / Vulkan:** Disabled in V1 due to mobile Vulkan driver fragmentation and build-time `glslc`/`SPIRV-Headers` host toolchain complexity.

## 5. GGUF Model Storage

- Models are stored in app-private storage (`filesDir/models/`) so no external storage permissions are required and models are automatically cleaned up on uninstall.
- In-progress downloads write to `<filename>.gguf.part` and are promoted to `<filename>.gguf` only after SHA-256 and GGUF header validation succeed.
- Pre-flight storage checks enforce at least `2x` free space (or model size + safety margin) before starting a download.

## 6. Model Catalogue & Download Flow

NxOff ships with a curated built-in model catalogue (defined by `ModelCatalogueEntry` in [`@nxoff/shared-types`](file:///c:/Users/acer/Desktop/NxOff/packages/shared-types/src/index.ts)).

### Required Catalogue Metadata Fields

| Field | Type | Purpose |
| :--- | :--- | :--- |
| `id` | `string` | Stable internal identifier |
| `displayName` | `string` | User-facing model title |
| `description` | `string` | Short capability summary |
| `filename` | `string` | Local GGUF filename |
| `downloadUrl` | `string` | Verified HTTPS download URL |
| `fileSizeBytes` | `number` | Exact byte size for disk check and progress |
| `sha256` | `string` | Lowercase hex SHA-256 digest |
| `quantization` | `string` | Quantization type (e.g., `Q4_K_M`) |
| `maxContextLength` | `number` | Model's native context limit |
| `recommendedContextLength` | `number` | Safe default mobile context length |
| `minRamMb` | `number` | Minimum device RAM required |
| `supportedAbi` | `'arm64-v8a'` | Required Android CPU ABI |
| `licenceName` / `licenceUrl` | `string` | Upstream licence name and reference URL |
| `chatTemplate` | `ChatTemplateKind` | Prompt/thinking formatting requirement |

### Source Verification Policy

No model entry may be added to the built-in catalogue with estimated or unverified values. Before inclusion in Phase 1+, each entry must be verified by:
1. Confirming the upstream repository, exact filename, and licence text/URL directly from the publisher.
2. Recording the exact byte length (`fileSizeBytes`) from the verified distribution artifact.
3. Computing or verifying the exact `sha256` digest against the published artifact.
4. Verifying `llama.cpp` architecture and chat template compatibility on a real `arm64-v8a` device.

## 7. SQLite Database (`packages/database`)

- Uses `expo-sqlite` for 100% local persistence.
- Stores:
  - `conversations` (`id`, `title`, `model_id`, `created_at`, `updated_at`)
  - `messages` (`id`, `conversation_id`, `role`, `content`, `thinking_content`, `created_at`, `tokens_per_second`)
  - `downloaded_models` (local path, verified status, file size, last used timestamp)
  - `preferences` (theme, active model ID, context cap, thread override, thinking mode toggle)

## 8. Device Compatibility Manager (`packages/device-manager`)

- Inspects total/available RAM (`ActivityManager.MemoryInfo`), free internal storage, CPU core count, and `arm64-v8a` support.
- Enforces safe context-length caps based on device RAM so `llama_context` KV-cache allocation does not trigger Android's Low Memory Killer (`LMK`).
- Hooks app lifecycle (`AppState` backgrounding and Android `onTrimMemory`) to unload the active model under OS memory pressure.

## 9. QA and Production Build Separation

- **QA / Development Builds:** `debug` / `development` variants with Metro dev client support, verbose native logging, and internal testing identifiers/labels.
- **Production Builds:** `release` variant with bundled JS (no Metro dependency), `-DCMAKE_BUILD_TYPE=Release`, R8/ProGuard minification, stripped native symbols, and release keystore signing.
- Built APKs are copied to the Git-ignored root `build app/` folder with clear version/variant filenames.

## 10. Offline and Online Boundaries

- **Online (Optional, User-Initiated Only):** Downloading a GGUF model from a verified HTTPS URL in the built-in catalogue.
- **Offline (Default & Core):** Model loading, prompt formatting, token generation, cancellation, chat history, search, settings, and model deletion all operate completely offline with zero network calls.
