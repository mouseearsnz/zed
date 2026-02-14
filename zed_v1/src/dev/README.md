# Development Tools

This directory contains development-only utilities for the Zed application.

## 🚀 Quick Start: Model Smoke Test

**Console only (current behavior):**
```javascript
await window.zedSmokeTest.runAllModels()
```

**Download results as text file:**
```javascript
await window.zedSmokeTest.runAllModels(true)
```

---

## Model Smoke Test

### Overview
The Model Smoke Test (`model-smoke-test.ts`) is an in-app testing utility that validates all configured AI models by sending a test prompt and reporting detailed results.

### How to Use
1. Open the Zed app in development mode
2. Open browser devtools (F12)
3. Run in console:
   ```javascript
   await window.zedSmokeTest.runAllModels()
   ```
4. **To download results as a text file:**
   ```javascript
   await window.zedSmokeTest.runAllModels(true)
   ```

### What It Tests
- **All configured providers**: OpenAI, Anthropic, Google
- **Model availability**: Detects which models are available based on API keys
- **API connectivity**: Tests actual API calls (not mocked)
- **Response handling**: Validates response parsing and error handling
- **Performance**: Measures latency for each model

### Output Format
The test provides:
- **Individual model results**: Status, latency, raw API response
- **Summary table**: Pass/fail counts by provider
- **Error details**: Specific failure reasons for failed models
- **Raw responses**: Full API response objects for debugging
- **Text file download**: Timestamped file with complete results (when `true` parameter is passed)

### Features
- **Sequential execution**: Tests models one after another (no delays for faster testing)
- **Timeout protection**: 60-second timeout per model
- **Raw response access**: Uses `debugReturnRaw` flag to get full API responses
- **Provider-specific handling**: Supports different API formats (Chat Completions, Responses API, etc.)
- **Error extraction**: Captures HTTP status codes and error messages
- **Smart validation**: Correctly detects failures vs successful responses
- **Text file export**: Downloadable timestamped report with full details

### Validation Logic
The smoke test now intelligently detects failures:

**✅ PASS Criteria:**
- Valid response text ≥ 20 characters
- No error wrapper strings (e.g., "[openai Error]")
- No raw error objects
- For Responses API: either status="completed" OR has output text
- For Chat Completions: has message content

**❌ FAIL Detection:**
- Provider error wrapper strings: `[openai Error]`, `[anthropic Error]`, `[google Error]`
- Raw error objects present in response
- Responses API with status ≠ "completed" AND no output text
- Chat Completions missing message content
- Output text empty or < 20 characters

### Download Format
When downloading results (`runAllModels(true)`), a text file is generated with:
- **Filename**: `model-smoke-test-YYYY-MM-DDTHH-MM-SS-sssZ.txt`
- **Contents**:
  - Test metadata (timestamp, summary stats)
  - Detailed results by provider
  - Complete raw API responses (formatted JSON)
  - Failed models summary
  - Human-readable formatting with clear section headers

Example file structure:
```
MODEL SMOKE TEST RESULTS
Generated: 2/14/2026, 11:10:30 PM
========================================

SUMMARY:
Total Models: 3
Passed: 2
Failed: 1
Success Rate: 66.7%

OPENAI RESULTS:
=================

Model: gpt-4o-mini
Status: PASS
Latency: 1234ms
Endpoint: /v1/chat/completions

RAW RESPONSE:
--------------------
{
  "id": "chatcmpl-abc123",
  "object": "chat.completion",
  ...
}
--------------------
```

### Implementation Details
- Uses existing `ModelFactoryV2` and client architecture
- Leverages `useModelSelection` for model discovery
- Adds DEV-only `debugReturnRaw` option to provider clients
- Backwards compatible - doesn't affect normal app operation

### Safety Features
- **No API key logging**: Never logs sensitive credentials
- **Development only**: Only loads in DEV environment
- **Minimal impact**: Uses existing code paths, no mocking
- **Error isolation**: One model failure doesn't stop others

## Test Files

### test-smoke.ts
Simple verification that the smoke test loads correctly and is available on `window.zedSmokeTest`.

### Running Tests
The smoke test automatically validates itself when loaded in development. Check the console for:
- `✅ Smoke test is available on window.zedSmokeTest` - Success
- `❌ Smoke test is not available` - Failure

## Troubleshooting

### Common Issues

1. **"No configured API keys found"**
   - Configure at least one provider in the app settings
   - Ensure API keys are properly saved

2. **"Model test timeout"**
   - Check network connectivity
   - Verify API key validity
   - Some models may be slow - 60s timeout is generous

3. **"Invalid API key format"**
   - Ensure API keys are correct format (e.g., OpenAI keys start with 'sk-')
   - Check for trailing spaces or extra characters

4. **TypeScript errors during development**
   - The smoke test uses type assertions for flexibility
   - Some `any` types are intentional for debugging

### Debug Mode
The smoke test automatically enables debug mode to get raw API responses. This includes:
- Full response objects with metadata
- HTTP status codes and headers
- Usage information (tokens, etc.)
- Endpoint information

### Provider-Specific Notes

**OpenAI**: 
- Supports both Chat Completions and Responses API
- Automatically routes GPT-5-pro models to Responses API
- Includes usage metadata and request IDs

**Anthropic**:
- Currently uses mock responses (real API integration pending)
- Provides realistic mock response structure
- Includes token usage estimates

**Google**:
- Uses Gemini API generateContent endpoint
- Includes candidate information and usage metadata
- Supports various model versions
