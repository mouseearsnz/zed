# Attachment Processing Console Logs - Testing Guide

This guide explains how to use console logging to verify attachment processing functionality.

## 🔍 What to Look For

### 1. File Upload Detection
```
=== FILE UPLOAD DETECTED ===
📁 Files selected: X
✅ File accepted: { fileName, fileSize, mimeType, fileIndex }
📎 Adding attachments to queue: X
```

**Verification Points:**
- ✅ File count matches selected files
- ✅ File metadata (name, size, type) is correct
- ✅ Only supported files are accepted
- ✅ Files over 5MB are rejected

### 2. Attachment Extraction
```
=== STARTING ATTACHMENT EXTRACTION ===
🔧 Extraction queue: X attachments
🔄 Extracting attachment: { id, fileName, fileSize, mimeType, currentStatus }
✅ Extraction completed: { fileName, status, extractedChars, lineCount }
=== ATTACHMENT EXTRACTION COMPLETE ===
```

**Verification Points:**
- ✅ All queued attachments are processed
- ✅ Extraction succeeds for supported files
- ✅ Character count and line count are reasonable
- ✅ Failed files show error messages

### 3. Auto-Scrubbing (Individual Attachments)
```
🔒 Auto-scrubbing attachment: filename.txt
🧹 Auto-scrubbing results: {
  fileName: "filename.txt",
  characterCountBefore: 1500,
  characterCountAfter: 1420,
  redactionsDetected: 3,
  redactionCategories: { EMAIL: 1, PHONE: 2 }
}
```

**Verification Points:**
- ✅ Character count decreases (content is redacted)
- ✅ Redactions are detected and counted
- ✅ Categories show counts only (NO sensitive values)
- ✅ No raw sensitive content logged

### 4. Combined Message Processing
```
=== PROCESSING ATTACHMENTS ===
📎 Total attachments detected: X
🔄 Processing attachment: { id, fileName, fileSize, mimeType, status }
✅ Attachment processing complete: {
  totalAttachments: X,
  processedAttachments: X,
  scrubbedTextsGenerated: X
}
📝 Combined message created: {
  userPromptLength: 50,
  attachmentTextsLength: 3000,
  combinedMessageLength: 3050
}
🔒 Scrubbing combined message (user prompt + attachments)
🧹 Final scrubbing results: {
  characterCountBefore: 3050,
  characterCountAfter: 2980,
  redactionsDetected: 5,
  redactionCategories: { EMAIL: 2, PHONE: 2, NAME: 1 }
}
=== FINAL MESSAGE PROCESSING COMPLETE ===
```

**Verification Points:**
- ✅ All attachments included in combined message
- ✅ User prompt + attachment texts combined correctly
- ✅ Final scrubbing processes entire message
- ✅ Total redactions include both prompt and attachments

### 5. Scrubber Registry Logs
```
=== ATTACHMENT EXTRACTION START ===
📎 Attachment detected: { id, fileName, fileSize, mimeType, status }
🔧 Using extractor: TextExtractor
📊 Extraction metadata: {
  extractedChars: 1500,
  lineCount: 45,
  extractionTime: "23ms",
  status: "success"
}
=== ATTACHMENT EXTRACTION COMPLETE ===

=== ATTACHMENT SCRUBBING START ===
🔒 Starting scrubbing for: { fileName, mimeType }
📝 Text before scrubbing: { characterCount: 1500 }
🧹 Scrubbing results: {
  characterCountBefore: 1500,
  characterCountAfter: 1420,
  redactionsDetected: 3,
  redactionCategories: { EMAIL: 1, PHONE: 2 }
}
=== ATTACHMENT SCRUBBING COMPLETE ===
```

**Verification Points:**
- ✅ Correct extractor used for each file type
- ✅ Extraction time is reasonable (< 1 second)
- ✅ Character counts match between steps
- ✅ Redaction categories are accurate

## 🚨 Security Verification

### ✅ What SHOULD be logged:
- File names (non-sensitive)
- File sizes (numbers only)
- MIME types (standard categories)
- Character counts (numbers only)
- Redaction counts (numbers only)
- Redaction categories (type names only)
- Processing status (success/fail states)

### ❌ What should NEVER be logged:
- **Raw file content** (no original text)
- **Sensitive values** (no emails, phones, names, etc.)
- **Extracted text before scrubbing**
- **Original content of redactions**
- **User passwords or API keys**

## 🧪 Test Scenarios

### Test 1: Single Text File
1. Upload a `.txt` file with personal info
2. Check: File detection → Extraction → Auto-scrubbing logs
3. Verify: No raw content logged, only metadata

### Test 2: Multiple Files
1. Upload `.txt`, `.md`, `.csv` files simultaneously
2. Check: Each file processed with correct extractor
3. Verify: Combined message includes all attachments

### Test 3: Unsupported File
1. Upload a `.pdf` or `.jpg` file
2. Check: Rejection message in logs
3. Verify: No extraction attempted for unsupported types

### Test 4: Large File
1. Upload a file > 5MB
2. Check: Size rejection in logs
3. Verify: No processing attempted

### Test 5: File with No Redactions
1. Upload a clean text file
2. Check: Zero redactions detected
3. Verify: Character counts remain the same

## 📊 Expected Log Patterns

### Successful Flow:
```
FILE UPLOAD → EXTRACTION → AUTO-SCRUBBING → COMBINED MESSAGE → FINAL SCRUBBING
```

### Error Flow:
```
FILE UPLOAD → REJECTION (size/type) OR EXTRACTION → FAILURE HANDLING
```

## 🔧 Debugging Tips

### If logs show missing data:
- Check file format support in `SUPPORTED_MIME_TYPES`
- Verify extractor registration in `ExtractorRegistry`
- Check file size limits (5MB max)

### If redactions not detected:
- Verify privacy scrubber settings are enabled
- Check if content matches privacy rules
- Review redaction categories in output

### If processing seems slow:
- Monitor extraction times in logs
- Check file sizes (larger files take longer)
- Verify caching is working (should see "Using cached extraction result")

## 📝 Console Commands

### Filter attachment logs:
```javascript
// In browser console, filter for attachment-related logs
console.clear();
// Upload files and watch for patterns above
```

### Monitor specific events:
```javascript
// Watch for redaction categories
console.log('Monitoring redaction categories...');
```

This comprehensive logging ensures testers can verify every step of attachment processing while confirming no sensitive data is ever exposed in logs.
