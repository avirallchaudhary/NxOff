# NxOff Git Workflow & Repository Rules

## 1. Root Repository Rules

- NxOff uses a single root Git repository at `C:\Users\acer\Desktop\NxOff`.
- Never create nested Git repositories inside `apps/*`, `packages/*`, or `modules/*`.
- **Explicit Approval Required:** Never run `git commit`, `git push`, tag creation, or branch publishing without explicit user approval.

## 2. Submodule Handling (`native/llama.cpp`)

- `native/llama.cpp` is a pinned Git submodule pointing to `https://github.com/ggml-org/llama.cpp.git` at commit `72a780e6a6b5e64aee96379f67765760003d7948`.
- **Read-Only Upstream:** Do not modify files inside `native/llama.cpp/` or change its pinned commit without explicit approval.
- After cloning on a new machine, run:
  ```powershell
  git submodule update --init --recursive
  ```

## 3. Branch Policy

- `main` is the primary integration branch.
- Feature and phase work should be developed cleanly and reviewed before any commit or merge is approved.

## 4. Ignored Files & Binary Prevention

The root [`.gitignore`](file:///c:/Users/acer/Desktop/NxOff/.gitignore) blocks large binaries, secrets, and generated native artifacts from entering Git:
- **AI Models:** `*.gguf`, `*.gguf.part` — **never** commit model weights.
- **Build Outputs:** `build/`, `build app/`, `*.apk`, `*.aab`, `android/.gradle/`, `android/app/build/`, `local.properties`
- **Signing Keys & Secrets:** `*.jks`, `*.keystore`, `.env`, `.env.*` (except `.env.example`)
- **Dependencies & Caches:** `node_modules/`, `.pnpm-store/`, `.expo/`, `dist/`, `web-build/`
- Generated native folders (`apps/mobile/android`, `apps/mobile/ios`) are also ignored by [`apps/mobile/.gitignore`](file:///c:/Users/acer/Desktop/NxOff/apps/mobile/.gitignore).

Before staging any files, always inspect `git status` to verify no `.gguf`, `.apk`, `.aab`, or keystore files are tracked.
