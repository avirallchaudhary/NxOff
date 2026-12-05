# NxOff — Root Agent & Git Workflow Policy

## Permanent Git Workflow Policy

- Antigravity manages all Git operations for this repository.
- Always inspect Git status (`git status`) before changing staging.
- Review files before staging to confirm they are safe and intended.
- Never stage secrets, credentials, `.env` files, signing keys (`*.jks`, `*.keystore`, `*.p8`, `*.p12`, `*.key`, `*.pem`), GGUF models (`*.gguf`, `*.gguf.part`), `node_modules`, build outputs, or generated artifacts (`*.apk`, `*.aab`, `.expo/`, `android/.gradle/`, `android/app/build/`, `build app/`).
- Preserve the pinned `native/llama.cpp` submodule (`72a780e6a6b5e64aee96379f67765760003d7948`) as a Git submodule gitlink; do not modify upstream source or update its commit without explicit approval.
- Never commit or push without explicit user approval.
- A request to prepare, audit, or inspect Git does not authorize committing or pushing.
- When the user explicitly approves a commit, perform staging verification and commit creation.
- When the user explicitly approves a push, perform pre-push checks, push to the approved remote and branch (`origin/main`), then verify the result.
- Never force push unless separately and explicitly authorized.
- Never rewrite shared Git history.
- Never silently discard user changes.
- Resolve conflicts carefully and report any unresolved conflicts.
