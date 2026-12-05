# NxOff Development Setup

## 1. Required Software

Verified local toolchain baseline:
- **Node.js:** `>= 22` (verified on `v24.19.0`)
- **pnpm:** `12.23.0` (`packageManager` in root [`package.json`](file:///c:/Users/acer/Desktop/NxOff/package.json))
- **JDK:** Temurin OpenJDK `25.0.5` (compatible with Gradle `9.4.1` and AGP `9.2.1`)
- **Android SDK:** Platforms `android-36` / `android-37.0`, Build-Tools `37.0.0`, Platform-Tools (`adb 1.0.41`)
- **Android NDK:** `27.1.12297006` (matches React Native `0.88.1`)
- **CMake (Android SDK):** `4.1.2` (satisfies `llama.cpp` Android minimum `3.31.6`)
- **Git:** With submodule support

### Recommended Android Toolchain Matrix

| Component | Version | Reason |
| :--- | :--- | :--- |
| Expo SDK | `~58.1.1` | Installed in `apps/mobile` |
| React Native | `0.88.1` | Installed in `apps/mobile` |
| Gradle | `9.4.1` | Required by `@react-native/gradle-plugin@0.88.1`; supports JDK 25 |
| AGP | `9.2.1` | Declared in RN `0.88.1` `libs.versions.toml` |
| Kotlin | `2.2.0` | Declared in RN `0.88.1` `libs.versions.toml` |
| compileSdk / targetSdk | `37` / `36` | Matches RN `0.88.1` and local SDK platforms |
| minSdk | `26` (or `28`) | Clean 64-bit `arm64-v8a` NDK support |
| NDK | `27.1.12297006` | Matches RN `0.88.1` and is installed locally |
| CMake | `4.1.2` | Installed locally; satisfies `llama.cpp` Android CMake `>= 3.31.6` |

## 2. Environment Configuration

Ensure the following environment variables are set on Windows:
- `JAVA_HOME`: `C:\Program Files\Eclipse Adoptium\jdk-25.0.5.8-hotspot\`
- `ANDROID_HOME`: `C:\Users\acer\AppData\Local\Android\Sdk`
- Add `%ANDROID_HOME%\platform-tools` to `PATH` so `adb` is available globally.

## 3. Workspace Installation

From the repository root (`C:\Users\acer\Desktop\NxOff`):

```powershell
# Initialize llama.cpp submodule if not already populated
git submodule update --init --recursive

# Install all workspace dependencies
pnpm install
```

## 4. Verification & Development Commands

```powershell
# List workspace packages
pnpm ls -r --depth 0

# Typecheck mobile app
pnpm typecheck

# Typecheck shared-types package
pnpm --filter @nxoff/shared-types typecheck

# Start Expo dev server
pnpm dev:mobile

# Launch Android dev build (Phase 1+ after native module setup)
pnpm android
```

## 5. Android Build Prerequisites

- Physical `arm64-v8a` Android device with USB Debugging enabled (or `arm64-v8a` emulator).
- Internet access during the first CMake configure if `GGML_CPU_KLEIDIAI=ON` fetches KleidiAI `v1.32.0` via CMake `FetchContent`.
- Ensure `android:extractNativeLibs="true"` is configured via Expo config plugin if `GGML_BACKEND_DL=ON` is enabled.

## 6. Common Troubleshooting

- **Nested `node_modules` or lockfile in `apps/mobile`:** Do not run `pnpm install` standalone inside `apps/mobile` with `--ignore-workspace`. Always install from the repository root so `pnpm-lock.yaml` stays unified.
- **`adb` not found in terminal:** Verify `%ANDROID_HOME%\platform-tools` is on `PATH` and restart the terminal.
- **NDK/CMake version mismatch:** Verify `27.1.12297006` and `4.1.2` are present under `%ANDROID_HOME%\ndk` and `%ANDROID_HOME%\cmake`.
- **Windows MAX_PATH errors when deleting `node_modules`:** Use `cmd /c "rmdir /s /q <path>"` instead of PowerShell `Remove-Item`.
