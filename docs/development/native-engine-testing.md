# Native Engine & Phase 1.5 Consumer Flow Testing

## 1. Automated Typechecks & Unit Tests
From repository root:
```powershell
pnpm typecheck
pnpm -r typecheck
pnpm --filter @nxoff/device-manager test
pnpm --filter @nxoff/model-manager test
pnpm --filter @nxoff/native-llama test
```
Automated coverage includes:
- Device capability normalization & Moto G05 4 GB physical RAM profile (`@nxoff/device-manager`)
- Catalogue metadata integrity & Moto G05 compatibility evaluation (`@nxoff/model-manager`)
- Friendly error mapping for `INSUFFICIENT_STORAGE`, `CHECKSUM_MISMATCH`, `DOWNLOAD_FAILED`
- Inference lifecycle, repetition/sampling options, cancellation, SAF import, HTTP download validation, and clipboard copy (`@nxoff/native-llama`)

## 2. Inference Quality & Repetition Fix Summary
- **Root cause:** `repeatPenalty` defaulted to `1.0f` (disabled in `llama_sampler_init_penalties`), and prompt tokens were not seeded into `common_sampler_accept(..., false)`, allowing `SmolLM2-360M-Instruct` to echo short prompts (`"Hello"`, `"Kya haal hai?"`).
- **Fixes:** Set default `repeatPenalty = 1.15f`, `penalty_last_n = 64`, `temperature = 0.4f`, `topP = 0.9f`, `topK = 40`, seeded prompt tokens into `common_sampler_accept(sampler, tok, false)`, guarded against duplicate BOS tokens, and checked `applied.additional_stops` before emitting tokens.
- **Model capability note:** `SmolLM2-360M-Instruct` is a 360M English-primary model; fluent Hindi/Hinglish is outside its training/capacity envelope.

## 3. Moto G05 End-to-End Test Checklist
1. **First Launch:** Install `app-release.apk` -> verify Welcome screen (`"Your AI. Your device. Your privacy."`) -> tap **Get Started**.
2. **Model Setup & Download:** Tap **Download Model** on `SmolLM2 360M Instruct` -> confirm prompt -> verify progress, interrupt/retry behavior, SHA-256 + GGUF validation, and automatic load into Chat.
3. **English & Hinglish Prompts:** Test `Hello`, `Hi, how are you?`, `What is offline AI?`, English follow-up, and Hinglish prompts (`Kya haal hai?`, `Tumhara naam kya hai?`, `2 + 2 kitna hota hai?`).
4. **Chat Controls:** Verify streaming, **Stop**, **Copy**, **Retry**, **New Chat**, **Clear** (with confirmation), and History persistence across app restarts.
5. **Airplane Mode & Lifecycle:** Enable Airplane Mode, force-close & reopen NxOff -> verify automatic model reload and offline inference.
6. **Models & Settings:** Test switching/deleting models (blocked while active) and Light/Dark/System themes.
