# Changelog

## 2026-01-05
### 12:38 — Privacy: Category-based controls implementation
- Added: PrivacySettings with category toggle map for granular control
- Added: 15 privacy categories with individual on/off toggles
- Added: PrivacySettingsModal with category controls and descriptions
- Added: Default categories (name/email/phone/address) ON, others OFF
- Added: Category-aware rule filtering in scrubber logic
- Added: Real-time privacy status indicator in TopBar
- Changed: Privacy button now opens comprehensive settings modal
- Changed: Rules only apply when their category is enabled
- Changed: Master toggle controls all scrubbing globally
- Why: Provide user control over privacy scrubbing while maintaining safety
- Files: src/privacy/types.ts, src/privacy/defaults.ts, src/privacy/storage.ts, src/privacy/scrubber.ts, src/components/privacy/PrivacySettingsModal.tsx, src/components/TopBar-v2.tsx

## 2026-01-05
### 00:32 — Security: Privacy Scrubber v1 implementation
- Added: Complete privacy scrubbing system with local-only processing
- Added: Two-phase redaction with deterministic overlap resolution
- Added: Conservative v1 rules across 4 priority tiers (Secrets → Financial → Network → Contact)
- Added: Preview-before-send modal with original/sanitized comparison
- Added: Privacy settings UI with rules editor and allowlist management
- Added: Boundary-safe redaction preventing partial word matches
- Added: Case-insensitive allowlist with normalization
- Added: Comprehensive unit tests covering all mandatory security cases
- Added: Integration into message send pipeline
- Added: Complete documentation and security guarantees
- Changed: ChatArea now scrubs messages before sending to providers
- Changed: Only sanitized content reaches external APIs
- Why: Ensure no sensitive content leaves device while maintaining user control
- Files: src/privacy/, src/components/privacy/, src/hooks/usePrivacyScrubber.ts, src/components/ChatArea-v2.tsx, docs/privacy-scrubber.md, src/privacy/scrubber.test.ts

## 2026-01-04
### 21:51 — UX: Obvious "New chat" button and auto-open chat
- Added: Labeled "New chat" button with primary styling in sidebar
- Added: Auto-initialization to always open with a chat selected
- Changed: Replaced icon-only button with labeled CTA button
- Changed: App now opens to most recent chat or creates new one if none exist
- Why: Improve UX by making primary action obvious and eliminating empty state
- Files: src/components/Sidebar.tsx, src/hooks/useChatStorage.ts

### 21:47 — Changelog system created
- Added: CHANGELOG.md with reverse chronological format
- Added: CONTRIBUTING.md with changelog update requirements
- Added: scripts/check-changelog.mjs for validation
- Why: Ensure consistent, maintainable development history tracking
- Files: CHANGELOG.md, CONTRIBUTING.md, scripts/check-changelog.mjs, package.json
