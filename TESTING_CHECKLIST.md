# Privacy Scrubber Application Testing Checklist

## 1. Core Privacy Scrubbing Functionality

### 1.1 Basic Scrubbing
- [ ] Scrub basic text with default settings
- [ ] Verify names are redacted when name category is enabled
- [ ] Verify emails are redacted when email category is enabled  
- [ ] Verify phone numbers are redacted when phone category is enabled
- [ ] Verify addresses are redacted when address category is enabled
- [ ] Verify hostnames are redacted when hostnames category is enabled
- [ ] Verify file paths are redacted when file paths category is enabled
- [ ] Verify usernames are redacted when usernames category is enabled
- [ ] Verify locations are redacted when locations category is enabled
- [ ] Verify financial info is redacted when financial category is enabled
- [ ] Verify government IDs are redacted when government IDs category is enabled
- [ ] Verify network info is redacted when network category is enabled
- [ ] Verify device info is redacted when device category is enabled
- [ ] Verify private keys are redacted when private keys category is enabled
- [ ] Verify passwords are redacted when passwords category is enabled
- [ ] Verify auth tokens are redacted when auth tokens category is enabled

### 1.2 Global Toggle
- [ ] Test global enable/disable functionality
- [ ] When disabled globally, verify NO redactions occur regardless of individual category settings
- [ ] When enabled globally, verify individual category settings are respected
- [ ] Verify global setting persists across page refreshes

### 1.3 Individual Category Toggles
- [ ] Enable/disable each category individually
- [ ] Verify disabled categories are not applied during scrubbing
- [ ] Verify enabled categories are applied during scrubbing
- [ ] Test category settings persistence across page refreshes

## 2. Custom Allowlist & Blocklist

### 2.1 Allowlist Functionality
- [ ] Add custom allowlist phrases
- [ ] Verify allowlist phrases are NOT redacted during scrubbing
- [ ] Test allowlist with case sensitivity (should be case-insensitive)
- [ ] Test allowlist with partial matches
- [ ] Verify allowlist phrases persist across page refreshes
- [ ] Edit existing allowlist phrases
- [ ] Delete allowlist phrases
- [ ] Test allowlist with special characters and spaces

### 2.2 Blocklist Functionality
- [ ] Add custom blocklist phrases
- [ ] Verify blocklist phrases are ALWAYS redacted during scrubbing
- [ ] Test blocklist with case sensitivity (should be case-insensitive)
- [ ] Test blocklist with partial matches
- [ ] Verify blocklist phrases persist across page refreshes
- [ ] Edit existing blocklist phrases
- [ ] Delete blocklist phrases
- [ ] Test blocklist with special characters and spaces

### 2.3 Allowlist vs Blocklist Precedence
- [ ] Test that blocklist overrides allowlist (same phrase in both lists)
- [ ] Test that custom rules override default category rules
- [ ] Verify precedence: Blocklist > Allowlist > Default Categories

## 3. User Flow & Integration

### 3.1 Chat Integration
- [ ] Send message with no attachments - verify scrubbing works
- [ ] Send message with attachments - verify attachment content is scrubbed
- [ ] Verify scrubbed content is sent to AI model
- [ ] Verify original content is NOT sent to AI model
- [ ] Test message history displays scrubbed content correctly

### 3.2 Attachment Processing
- [ ] Upload supported file types (CSS, LOG, TXT, etc.)
- [ ] Upload unsupported file types - verify proper error handling
- [ ] Upload files larger than 5MB - verify size limit enforcement
- [ ] Verify attachment extraction works for supported file types
- [ ] Verify attachment scrubbing applies current privacy settings
- [ ] Test multiple attachments in single message
- [ ] Remove attachment - verify preview is cleared (regression test)
- [ ] Re-add attachment after removal - verify functionality works

### 3.3 Settings Changes Impact
- [ ] Change privacy settings while attachment is active - verify immediate re-scrubbing
- [ ] Change settings while text is in scrubber preview - verify immediate update
- [ ] Add new blocklist word - verify existing content re-scrubs automatically
- [ ] Remove blocklist word - verify existing content updates automatically
- [ ] Toggle category on/off - verify immediate effect on active content

## 4. UI/UX Testing

### 4.1 Privacy Settings Modal
- [ ] Open/close privacy settings modal
- [ ] Verify modal backdrop click closes modal
- [ ] Verify Escape key closes modal
- [ ] Verify focus management (focus returns to previous element)
- [ ] Test modal scroll behavior with many categories
- [ ] Verify all changes auto-save without "Done" button
- [ ] Test modal responsiveness on mobile devices

### 4.2 Chat Interface
- [ ] Verify scrub button enables/disables based on input
- [ ] Verify send button state during scrubbing/sending
- [ ] Test error message display and auto-dismissal
- [ ] Verify loading states during AI response generation
- [ ] Test message auto-scroll to bottom
- [ ] Verify no "..." messages appear during AI responses (regression test)

### 4.3 Custom Phrases Interface
- [ ] Add new allowlist/blocklist items
- [ ] Edit existing phrases inline
- [ ] Enable/disable individual phrases
- [ ] Delete phrases
- [ ] Test search functionality for both lists
- [ ] Verify phrase naming conventions (ALLOW_1, CUSTOM_1, etc.)

## 5. Data Persistence

### 5.1 Settings Storage
- [ ] Verify privacy settings persist across browser sessions
- [ ] Test settings persistence after browser restart
- [ ] Verify custom phrases persist across browser sessions
- [ ] Test corrupted settings recovery (graceful fallbacks)

### 5.2 Chat History
- [ ] Verify chat history persists across page refreshes
- [ ] Test chat history after browser restart
- [ ] Verify most recent chat is auto-selected on page load
- [ ] Test chat deletion functionality
- [ ] Verify new chat creation when no chats exist

## 6. Edge Cases & Error Handling

### 6.1 Content Edge Cases
- [ ] Empty message scrubbing
- [ ] Very long message scrubbing (>10,000 characters)
- [ ] Message with only special characters
- [ ] Message with mixed languages
- [ ] Message with emojis and unicode characters
- [ ] Message with HTML/Markdown content

### 6.2 Settings Edge Cases
- [ ] All categories disabled + global enabled
- [ ] Global disabled + individual categories enabled
- [ ] Rapid category toggling (multiple quick changes)
- [ ] Invalid custom phrase inputs (empty, special chars only)
- [ ] Very long custom phrases
- [ ] Duplicate custom phrases

### 6.3 Network & API Edge Cases
- [ ] AI API timeout during message sending
- [ ] AI API error responses
- [ ] Network connectivity issues
- [ ] Invalid API key scenarios
- [ ] Rate limiting from AI providers

## 7. Performance Testing

### 7.1 Large Content Handling
- [ ] Scrub large documents (>1MB)
- [ ] Multiple large attachments
- [ ] Performance with many custom phrases (100+)
- [ ] Memory usage during extended sessions

### 7.2 UI Performance
- [ ] Modal open/close speed
- [ ] Category toggle responsiveness
- [ ] Search functionality with large lists
- [ ] Message sending performance

## 8. Cross-Browser Testing

- [ ] Test in Chrome/Chromium
- [ ] Test in Firefox
- [ ] Test in Safari
- [ ] Test in Edge
- [ ] Verify consistent behavior across browsers

## 9. Security Testing

### 9.1 Data Privacy
- [ ] Verify no sensitive data is logged to console in production
- [ ] Verify scrubbed content is what gets sent to external APIs
- [ ] Test that original sensitive content never leaves browser
- [ ] Verify local storage encryption (if implemented)


## 10. Regression Testing

### 10.1 Previous Bug Fixes
- [ ] Verify new chat creation on refresh is fixed
- [ ] Verify "..." messages don't appear in responses
- [ ] Verify attachment removal clears scrubber preview
- [ ] Verify privacy settings changes apply immediately to active content
- [ ] Verify preview modal reopens correctly after cancellation

---

## Testing Notes

### Priority Levels:
- **P0**: Core functionality failures (scrubbing not working, data loss)
- **P1**: Major UX issues (can't save settings, modal broken)
- **P2**: Minor UX issues (slow performance, confusing interface)
- **P3**: Edge cases and nice-to-have fixes

### Test Environment Setup:
1. Clear browser local storage before testing
2. Test with realistic data (real names, emails, etc.)
3. Test both authenticated and unauthenticated states
4. Use browser dev tools to monitor network requests
5. Test with both light and dark themes (if applicable)

### Automated Testing Suggestions:
- Unit tests for scrubbing logic
- Integration tests for settings persistence
- E2E tests for critical user flows
- Performance benchmarks for large content
