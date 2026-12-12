# Changelog

All notable changes to **NxOff** are documented in this file.

## [1.0.0] - 2026-12-12

### Added
- **Offline Native AI Engine (`@nxoff/native-llama`):** Custom Expo native module integrating `llama.cpp` (pinned at `72a780e6a6b5e64aee96379f67765760003d7948`) over Kotlin, JNI, and C++ for `arm64-v8a` CPU inference.
- **Streaming & Lifecycle Controls:** Incremental UTF-8 token streaming, thread-safe generation cancellation, duplicate-BOS guard, repeat penalty tuning, and model load/unload timing telemetry.
- **In-App Model Catalogue & Verified Downloads (`@nxoff/model-manager`):**
  - Default model: **SmolLM2 360M Instruct** (`Q4_K_M`, Apache-2.0, ~271 MB).
  - Optional model: **Llama 3.2 1B Instruct** (`Q4_K_M`, Llama 3.2 Community License, ~808 MB) with explicit user confirmation before switching.
  - SHA-256 verification, GGUF header/architecture validation, and atomic app-private storage management.
- **Device & Memory Safety (`@nxoff/device-manager`):** 5-state compatibility assessment (`compatible`, `compatible_with_limitations`, `insufficient_memory`, `insufficient_storage`, `unsupported_architecture`), physical RAM budgeting, and Android thermal status detection (`PowerManager.getCurrentThermalStatus()`).
- **Local Persistence (`@nxoff/database`):** SQLite storage for conversations, messages, preferences, and isolated benchmark records.
- **Consumer Mobile App (`@nxoff/mobile`):** First-launch onboarding, model setup, chat interface with multiline keyboard-aware composer, copy/retry/clear actions, model manager, history, and Light/Dark themes (`@nxoff/design-system`).
- **Automated Test Suite:** 19 unit tests across `@nxoff/device-manager`, `@nxoff/model-manager`, `@nxoff/native-llama`, and `@nxoff/mobile`, plus TypeScript typechecking and Android Debug/Release builds.

### Known Limitations
- Release APKs in `v1.0.0` are debug-signed for local QA and are not Play Store production-signed builds.
- Physical-device benchmarking on the Motorola Moto G05 for **Llama 3.2 1B Instruct** is pending manual verification; **SmolLM2 360M Instruct** remains the default model.
