# NxOff

**Your AI. Your device. Your privacy.**

NxOff is a privacy-first, offline Android AI assistant powered by on-device `llama.cpp` inference, GGUF models, and a custom Kotlin + JNI + C++ native bridge.

Conversations and inference run locally on your Android device with no mandatory account, no cloud AI backend, and no conversation data leaving your phone. Internet connectivity is used only when you explicitly choose to download an approved GGUF model inside the app.

---

## Features

- **Offline On-Device Inference:** Runs `llama.cpp` locally on Android `arm64-v8a` CPUs with zero cloud inference dependency.
- **GGUF Model Support:** Loads quantized GGUF models with header, architecture, and file-size validation prior to inference.
- **In-App Model Catalogue & Download:** One-tap model downloads with progress tracking, cancellation, and SHA-256 verification.
- **Device-Aware Compatibility Assessment:** Evaluates physical RAM (excluding swap/RAM Boost), live available RAM, internal storage headroom, CPU architecture, context length, and thermal state across 5 verdicts (`compatible`, `compatible_with_limitations`, `insufficient_memory`, `insufficient_storage`, `unsupported_architecture`).
- **Local Chat History:** Persists conversations, messages, and preferences locally in SQLite (`expo-sqlite`).
- **Model Management:** Switch between installed models with explicit confirmation, inspect compatibility, and safely delete unused models.
- **Streaming & Cancellation:** Incremental UTF-8 token streaming with thread-safe generation cancellation and clean model unloading.
- **Light & Dark Themes:** Minimalist, privacy-first UI with restrained sage-green accents and system/light/dark theme support.
- **Device, Thermal & Benchmark Infrastructure:** Collects live Android RAM, storage, SoC, and thermal status (`PowerManager`), plus separate SQLite benchmark recording (`loadDurationMs`, `ttftMs`, `tokensPerSecond`, `unloadDurationMs`).

---

## Screenshots

> Screenshots from physical device testing will be added in a future documentation update.
>
> - *Welcome & Model Setup* — *(placeholder)*
> - *Offline Chat & Streaming* — *(placeholder)*
> - *Models & Compatibility Screen* — *(placeholder)*
> - *Settings & Device Diagnostics* — *(placeholder)*

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Mobile UI** | React Native `0.88.1`, React `19.3.0`, Expo SDK `~58.1.1` (Development Build / Expo Modules API) |
| **Language** | TypeScript `~6.0.3`, Kotlin `2.2.10`, C++17 |
| **Native Inference** | `llama.cpp` (pinned Git submodule `72a780e`), Android JNI, Android NDK `27.1.12297006`, CMake `4.1.2` |
| **Model Format** | GGUF (`arm64-v8a` CPU inference) |
| **Local Storage** | SQLite via `expo-sqlite` `~58.0.18` |
| **Monorepo Tooling** | `pnpm` workspace (`pnpm@12.23.0`), Node.js `>=22` |
| **Android Build** | Gradle `9.4.1`, Android Gradle Plugin `9.2.1`, `minSdk 26`, `targetSdk 36`, `compileSdk 37` |

---

## Architecture

```
React Native UI
   → TypeScript Engine API (@nxoff/native-llama)
      → Expo Native Module (NativeLlamaModule.kt)
         → Android JNI (LlamaEngineBridge.kt / nxoff_llama_jni.cpp)
            → llama.cpp (native/llama.cpp)
               → GGUF Model (app-private storage)
```

```mermaid
flowchart LR
    UI["React Native UI<br/>(apps/mobile)"] --> TS["TypeScript Engine API<br/>(@nxoff/native-llama)"]
    TS --> KT["Expo Native Module<br/>(NativeLlamaModule.kt)"]
    KT --> JNI["JNI Bridge<br/>(nxoff_llama_jni.cpp)"]
    JNI --> LLAMA["llama.cpp<br/>(arm64-v8a CPU)"]
    LLAMA --> GGUF["GGUF Weights<br/>(App-Private Storage)"]
    UI --> DB["SQLite Storage<br/>(@nxoff/database)"]
    KT --> DEV["Device & Thermal Info<br/>(DeviceCapabilityProvider.kt)"]
```

---

## Repository Structure

```text
NxOff/
├── apps/
│   └── mobile/                  # Expo React Native Android app, branding, config plugins, Android project
├── modules/
│   └── native-llama/            # Expo native module (TypeScript API, Kotlin module, JNI C++ & CMake)
├── packages/
│   ├── database/                # SQLite persistence (conversations, messages, preferences, benchmarks)
│   ├── design-system/           # Light/Dark themes and color tokens
│   ├── device-manager/          # Device capability normalization & 5-state compatibility assessment
│   ├── model-manager/           # Model catalogue, SHA-256 metadata, friendly errors, benchmark helpers
│   └── shared-types/            # Shared TypeScript contracts
├── native/
│   └── llama.cpp/               # Pinned upstream llama.cpp Git submodule (72a780e)
├── assets/
│   └── branding/                # Official NxOff reference logo and extracted transparent mark
├── docs/
│   ├── architecture/            # System, decision, and native engine architecture docs
│   └── development/             # Setup, Android native build, Git workflow, and testing docs
├── package.json                 # Root workspace manifest
├── pnpm-workspace.yaml          # pnpm workspace definition
└── tsconfig.base.json           # Shared TypeScript base configuration
```

---

## Installation and Development (Windows)

### Prerequisites

- **Node.js:** `22+` (verified on `24.19.0`)
- **pnpm:** `12.23.0`
- **JDK:** Temurin `25.0.5` (or compatible JDK for Gradle `9.4.1`)
- **Android Studio / SDK:** `compileSdk 37`, `targetSdk 36`, `minSdk 26`, Build Tools `37.0.0`
- **Android NDK:** `27.1.12297006`
- **CMake:** `4.1.2` (or `3.22.1+`)

### Setup & Build Commands

```powershell
# 1. Clone with the pinned llama.cpp submodule
git clone --recurse-submodules https://github.com/avirallchaudhary/NxOff.git
cd NxOff

# 2. Install workspace dependencies
pnpm install --frozen-lockfile

# 3. Typecheck and run workspace unit tests
pnpm typecheck
pnpm --filter @nxoff/device-manager test
pnpm --filter @nxoff/model-manager test
pnpm --filter @nxoff/native-llama test
pnpm --filter @nxoff/mobile test

# 4. Build Android Debug and Release APKs
Set-Location apps\mobile\android
.\gradlew.bat assembleDebug assembleRelease --no-daemon
```

---

## Model Information and Licensing

NxOff **does not bundle GGUF model weights** in the APK or Git repository. Models are downloaded by the user at runtime into app-private storage and verified with SHA-256 and GGUF header inspection. Application source code and third-party model weights are governed by their respective licenses.

| Model | Quantization | Approx. Size | Upstream Model | GGUF Publisher | Model Licence |
|---|---|---|---|---|---|
| **SmolLM2 360M Instruct** *(Default)* | `Q4_K_M` | ~271 MB | `HuggingFaceTB/SmolLM2-360M-Instruct` | `bartowski/SmolLM2-360M-Instruct-GGUF` | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| **Llama 3.2 1B Instruct** *(Optional)* | `Q4_K_M` | ~808 MB | `meta-llama/Llama-3.2-1B-Instruct` | `bartowski/Llama-3.2-1B-Instruct-GGUF` | [Llama 3.2 Community License](https://www.llama.com/llama3_2/license/) |

- Llama 3.2 attribution: *"Llama 3.2 is licensed under the Llama 3.2 Community License, Copyright © Meta Platforms, Inc. All Rights Reserved."*

---

## Device Compatibility

On-device LLM inference is resource-intensive and varies significantly across Android hardware. Compatibility is evaluated dynamically using:

- **Physical RAM** (never counting Android RAM Boost or swap as physical RAM)
- **Currently available RAM** at load time
- **Internal storage headroom** (model size + 512 MiB buffer)
- **CPU architecture** (`arm64-v8a` required)
- **Context length & KV-cache/runtime overhead**
- **Device thermal status** (`PowerManager.getCurrentThermalStatus()` on API 29+)

**Documented Development Target:** Motorola Moto G05 (4 GB physical RAM / ~3.6 GiB OS-usable, 64 GB storage, `arm64-v8a`, Android 15 API 35). Universal Android compatibility is not claimed.

---

## Privacy

- **No Mandatory Account:** No login, sign-up, or user tracking.
- **No Cloud Inference:** All prompt formatting, tokenization, and text generation execute on-device via `llama.cpp`.
- **Local Conversation History:** Chats and benchmarks are stored locally in SQLite on the device.
- **App-Private Model Storage:** Imported/downloaded GGUF weights live in app-private storage.

---

## Testing

Verified automated checks for `v1.0.0`:

- **TypeScript Typecheck (`pnpm typecheck`):** PASS
- **Workspace Unit Tests:** **19 / 19 PASS**
  - `@nxoff/device-manager`: 7 / 7 PASS
  - `@nxoff/model-manager`: 5 / 5 PASS
  - `@nxoff/native-llama`: 5 / 5 PASS
  - `@nxoff/mobile`: 2 / 2 PASS
- **Android Debug & Release Builds (`assembleDebug assembleRelease`):** PASS
- **Physical Device Benchmarking (Moto G05 — Llama 3.2 1B):** Pending manual verification on physical hardware.

---

## Roadmap

### Completed (`v1.0.0`)
- Custom Expo native module (`@nxoff/native-llama`) with Kotlin + JNI + C++ + `llama.cpp`
- Safe GGUF validation, SHA-256 verification, and in-app download/import
- 5-state device capability & memory safety system with thermal detection
- Local SQLite conversation history & separate benchmark tracking
- Consumer Light/Dark UI with streaming responses and cancellation
- Dual-model catalogue (`SmolLM2 360M Instruct` default + `Llama 3.2 1B Instruct` optional)

### Planned
- Physical Moto G05 comparative benchmarking for `Llama 3.2 1B Instruct`
- Production release keystore signing for Play Store distribution
- Optional GPU/Vulkan backend evaluation for supported devices
- Voice input, multimodal/image understanding, and optional encrypted backup (not yet implemented)
