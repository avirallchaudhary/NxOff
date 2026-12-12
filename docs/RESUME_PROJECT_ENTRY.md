# NxOff — Resume Project Entry

**Project Title:** NxOff — Offline Android AI Assistant (`v1.0.0`)  
**Repository:** https://github.com/avirallchaudhary/NxOff  

**One-Line Summary:**  
Privacy-first offline Android AI assistant running quantized GGUF language models locally via a custom React Native, Expo Native Module, Kotlin, JNI, C++, and `llama.cpp` inference pipeline.

**Technology Stack:**  
React Native, Expo Modules API, TypeScript, Kotlin, C++, Android JNI, Android NDK, CMake, `llama.cpp`, GGUF, SQLite (`expo-sqlite`), `pnpm` Monorepo, Android (`arm64-v8a`)

**Engineering Highlights:**
- Architected a cross-layer native inference bridge (`React Native -> TypeScript -> Expo Kotlin Module -> JNI -> C++ -> llama.cpp`) supporting UTF-8 token streaming, thread-safe generation cancellation, duplicate-BOS prevention, and safe model lifecycle management on `arm64-v8a`.
- Engineered a 5-state device-aware compatibility and memory-safety engine evaluating physical RAM (excluding swap/RAM Boost), live available memory, KV-cache overhead, internal storage headroom, CPU ABI, and Android thermal status (`PowerManager`) before loading models.
- Built an in-app GGUF model download and validation pipeline featuring SHA-256 checksum verification, GGUF header/architecture inspection, atomic app-private storage, and explicit confirmation guards for model switching.
- Implemented local-first SQLite persistence (`expo-sqlite`) separating conversation history from engine benchmark telemetry (`loadDurationMs`, `ttftMs`, `tokensPerSecond`, `unloadDurationMs`), achieving 19/19 passing workspace unit tests, clean TypeScript verification, and passing Android Debug/Release builds.
