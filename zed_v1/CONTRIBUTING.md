# Contributing to Zed v1

## Development Workflow

### Changelog Requirements
**Every PR/change must add an entry to CHANGELOG.md**

- Append to the top under today's date
- Use the exact format shown in existing entries
- Include only sections that apply (Added / Changed / Fixed)
- Keep entries short, factual, and actionable

### Changelog Format
```
## YYYY-MM-DD
### HH:MM — Short title
- Added: What was added
- Changed: What was changed  
- Fixed: What was fixed
- Why: Reason (1 line max, when helpful for troubleshooting)
- Files: Most important files touched
```

### Validation
Run changelog check before committing:
```bash
npm run check:changelog
```

This fails if you have staged changes but haven't updated CHANGELOG.md.

### Code Style
- Keep changes minimal and focused
- Add comments for extension points
- Document assumptions clearly
- Follow existing patterns

## Development Setup

1. Clone and install dependencies
2. Run `npm run dev` for web preview
3. Run `npm run tauri dev` for desktop app
4. Update CHANGELOG.md for every change
