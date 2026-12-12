# Android Native Build Guide

## 1. Supported ABI & Toolchain
- **Target ABI:** `arm64-v8a` only (enforced via `abiFilters "arm64-v8a"` and `reactNativeArchitectures=arm64-v8a`).
- **NDK:** `27.1.12297006` (matches React Native `0.88.1`).
- **CMake:** `4.1.2` (satisfies `cmake_minimum_required(VERSION 3.31.6)`).
- **Gradle / AGP / JDK:** Gradle `9.4.1`, AGP `9.2.1`, Temurin JDK `25.0.5`.

## 2. CMake Configuration (`modules/native-llama/android/src/main/cpp/CMakeLists.txt`)
- Links `native/llama.cpp` via `add_subdirectory`.
- Enables `GGML_SYSTEM_ARCH=ARM`, `GGML_CPU_KLEIDIAI=ON`, `GGML_OPENMP=ON` for `arm64-v8a`.
- Gradle `externalNativeBuild` passes:
  - `-DCMAKE_BUILD_TYPE=Release`
  - `-DBUILD_SHARED_LIBS=ON`
  - `-DLLAMA_BUILD_APP=OFF`
  - `-DLLAMA_BUILD_COMMON=ON`
  - `-DLLAMA_OPENSSL=OFF`
  - `-DGGML_NATIVE=OFF`
  - `-DGGML_BACKEND_DL=ON`
  - `-DGGML_CPU_ALL_VARIANTS=ON`
  - `-DGGML_LLAMAFILE=OFF`

## 3. Expo CNG Configuration
[`apps/mobile/plugins/withNxOffAndroid.js`](file:///c:/Users/acer/Desktop/NxOff/apps/mobile/plugins/withNxOffAndroid.js) configures:
- `expo.useLegacyPackaging=true` in `gradle.properties` (sets `jniLibs.useLegacyPackaging = true` for `GGML_BACKEND_DL=ON` without violating AGP 9's `android:extractNativeLibs` manifest check).
- `abiFilters "arm64-v8a"` in `app/build.gradle` and `reactNativeArchitectures=arm64-v8a` in `gradle.properties`.
- `android.minSdkVersion=26` in `gradle.properties`.
- CMake `4.1.2` and a short `buildStagingDirectory` (`build/c/<subproject>`) for native library subprojects to avoid Windows 260-character `MAX_PATH` limits in `node_modules/.pnpm`.

## 4. Build Commands
From repository root:
```powershell
pnpm install
$env:EXPO_NO_TELEMETRY="1"; pnpm --filter @nxoff/mobile exec expo prebuild --platform android --no-install
Push-Location apps/mobile/android
.\gradlew.bat assembleDebug --no-daemon
Pop-Location
```

## 5. Troubleshooting
- **First build network requirement:** CMake `FetchContent` downloads KleidiAI `v1.32.0` during the first configure step; subsequent builds use the cached `_deps` directory.
- **Dynamic backend load failure:** Ensure `expo.useLegacyPackaging=true` is set in `gradle.properties` so `.so` backends are extracted to `nativeLibraryDir`.
