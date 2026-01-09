# Manual Test Files for Attachment + Privacy Scrubbing + Persistence

This folder contains test files to verify attachment upload, privacy scrubbing, and local persistence functionality works correctly.

## Test Files

### 1. Basic Files
- **sample.txt** - Simple text content with various characters
- **sample.md** - Markdown with headers, bold, links, code blocks
- **sample.csv** - CSV data with valid and invalid rows
- **sample.json** - JSON configuration with nested data
- **sample.log** - Log entries with timestamps and levels

### 2. Privacy Test Files
- **secrets.txt** - Contains all tiers of sensitive information:
  - Tier 1: Names (John Smith)
  - Tier 2: Email (john.smith@example.com)
  - Tier 3: Phone, Address
  - Tier 4: Credit Card, SSN, API Key, Password

- **emails.csv** - CSV with valid and invalid email formats

## Manual Test Checklist

### Basic Functionality
1. **Upload each file type** (.txt, .md, .csv, .json, .log)
2. **Verify status changes**: Pending → Parsed → Scrubbed
3. **Check character counts** in attachment status chips
4. **Test multiple files** at once
5. **Remove attachments** using X button

### Privacy Scrubbing
1. **Upload secrets.txt** + type message → Should redact ALL sensitive info
2. **Upload emails.csv** + type message → Should redact emails only
3. **Check preview modal** shows redacted content properly
4. **Verify console shows original vs sanitized content**
5. **Confirm "unsanitized content never transmitted" in logs**

### Local Persistence (NEW)
1. **Upload files and refresh page** → Attachments should persist across refresh
2. **Check localStorage** for 'zed_attachments' metadata
3. **Check secure storage** for 'attachment_cache_*' encrypted content
4. **Test settings persistence** → Attachment settings should save/load
5. **Verify cache expiry** → Old cached entries should be cleaned up
6. **Test "Do not persist extracted text" setting** (if implemented)
7. **Clear browser storage** → Should remove all attachment data
8. **Test memory limits** → Cache should respect maxCacheSize setting

### Settings UI (NEW)
1. **Find attachment settings** in app settings/preferences
2. **Toggle "persistExtractedText"** setting
3. **Toggle "persistSanitizedText"** setting  
4. **Adjust cache size** and **expiry days** settings
5. **Clear cache** button should work
6. **Settings should persist** across browser sessions

### Error Handling
1. **Empty files** → Should show "failed" status
2. **Oversized files** → Should reject >5MB files
3. **Invalid formats** → Should show appropriate error messages
4. **Mixed success/failure** → Should process valid files even if some fail
5. **Storage failures** → Should handle localStorage/secureStorage errors gracefully

### Migration Notes
- **No schema changes** - Uses existing localStorage + SecureStorage patterns
- **Backward compatibility** - Existing chats should continue working
- **Data isolation** - Attachment data separate from chat data
- **Security** - Extracted text stored encrypted, original text never persisted

### Expected Results
- All sensitive information should be replaced with tokens like [NAME_1], [EMAIL_1], etc.
- Original content should be preserved in memory but never sent to API
- User should see clear preview of what will be sent
- Attachment status should update to "scrubbed" after processing
- Settings changes should persist across browser sessions
- Cache should respect size and time limits
- Storage failures should not crash the app

## Testing Notes
- Test in different browsers if possible
- Check browser dev tools for localStorage contents
- Verify secure storage encryption is working
- Test with files containing special characters and Unicode
- Verify cache cleanup works correctly over time
