# AI_HANDOFF — TabletKeff

Updated: 2026-12-16

## Shared workflow for ChatGPT and Claude
This file is the shared handoff point for work on this repository. Before changes, read this file, README.md, PENDING_APP_UPDATES.md, docs/next-agent-version.md, and recent commits/PRs. Record each completed task with date, assistant, branch, commit, files changed, tests actually run, outstanding issues, and next steps. Do not claim automatic synchronization of conversations; only committed changes are shared. Avoid concurrent edits to the same files without coordination.

## Current task
Bluetooth button alongside Wi-Fi in Android tablet home UI. Search/pair supported devices including keyboards, mice, and robots; use Android native Bluetooth facilities and check Device Owner/kiosk permissions. Specification: docs/bluetooth-and-ai-handoff.md.

## Status
Specification documented; implementation not started; no device tests run.

## Release freeze
Do not change or rebuild the submitted v102 APK, merge Android changes into main, trigger a production release, or update tablets without explicit user approval. v100 remains deployed per PENDING_APP_UPDATES.md. This handoff exists only on feature/bluetooth-planning until approved for integration.

## For other repositories
Adopt an analogous AI_HANDOFF.md in each project, after checking its own release constraints and obtaining permission to write. There is no automatic cross-repository sync.
