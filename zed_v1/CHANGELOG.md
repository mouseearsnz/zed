# Changelog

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
