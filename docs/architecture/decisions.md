# NxOff Architecture Decision Records (ADRs)

## ADR-001: Android-Only V1
- **Decision:** Target Android (`arm64-v8a`) exclusively for V1.
- **Rationale:** Focuses engineering, NDK build tuning, memory profiling, and APK release automation on a single mobile platform before considering iOS/Metal.

## ADR-002: `llama.cpp` and GGUF Format
- **Decision:** Use `llama.cpp` as the native inference engine and GGUF as the sole model weight format.
- **Rationale:** `llama.cpp` provides mature C/C++ CPU inference on `arm64-v8a` (with Arm KleidiAI kernels), broad model architecture support, and single-file GGUF distribution with embedded tokenizer/chat template metadata.

## ADR-003: No Mandatory Backend
- **Decision:** NxOff has no backend server for inference, chat sync, or configuration.
- **Rationale:** Eliminates server hosting costs, latency, and privacy exposure. The app remains functional indefinitely without external services.

## ADR-004: No Mandatory Authentication
- **Decision:** No user accounts, login screens, or API keys are required.
- **Rationale:** Aligns with offline-first utility and zero-friction onboarding.

## ADR-005: Local-First Privacy
- **Decision:** All prompts, generated responses, chat history (SQLite), preferences, and downloaded models remain strictly on-device in app-private storage.
- **Rationale:** Guarantees user data never leaves the device during inference.

## ADR-006: Built-In Curated Model Catalogue
- **Decision:** Provide a built-in catalogue of vetted GGUF models with verified URLs, byte sizes, SHA-256 checksums, and RAM/context guidance.
- **Rationale:** Prevents users from downloading incompatible architectures, corrupted files, or oversized models that crash on mobile RAM limits.

## ADR-007: Separate QA and Production Builds
- **Decision:** Maintain distinct QA (debug/dev) and Production (signed release) Android build configurations.
- **Rationale:** Keeps debugging tools and verbose logs out of production APKs while ensuring release builds are fully self-contained and offline-capable.

## ADR-008: Pinned Native Dependency Policy
- **Decision:** Pin `native/llama.cpp` as a Git submodule at commit `72a780e6a6b5e64aee96379f67765760003d7948` and treat upstream source as read-only.
- **Rationale:** Ensures reproducible native builds and prevents accidental drift or merge conflicts. All custom JNI/C++ glue lives in `modules/native-llama/`.
