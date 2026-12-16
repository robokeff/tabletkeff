# QR scanner — TabletKeff requirements

Date: 2026-12-16. Status: approved requirements only, NOT implemented or tested.

## Universal profile tile
- Add a built-in tile labelled **סריקת QR** with QR icon to the home screen of **every profile**, including existing and newly created profiles, automatically without manual per-profile setup.
- The tile should be a system/built-in feature, not a user-created website link. Avoid duplicate tiles on sync/profile changes. Define ordering/visibility behavior consistently with existing system tiles; do not erase user tiles.
- Tap opens camera solely for scanning QR, with no photo capture button and no image saving/upload.
- For scanned HTTP/HTTPS URLs: open **any** valid web URL in TabletKeff's internal browser, **without applying the website allowlist**. This is an intentional QR-only exception. External browsers remain subject to kiosk restrictions.
- Reject non-web schemes, unsafe intents, javascript:, file:, content:, and unexpected redirects to privileged Android actions. Treat QR content as untrusted; preserve device policies. Offer clear error for malformed codes and return to home.
- Verify behavior for every profile, new/existing profiles, offline and camera permission denied, kiosk navigation, QR scanning and URL opening, browser back/home, and that non-QR browsing still obeys normal restrictions.

## Release freeze
Do not modify or rebuild submitted v102 APK, merge changes to main, publish a release or update devices without explicit user approval. Work is documentation-only on feature/bluetooth-planning. Refer to PENDING_APP_UPDATES.md and AI_HANDOFF.md.
