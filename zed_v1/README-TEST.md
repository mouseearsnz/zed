# Model API Test Script

This script tests all configured model providers by making actual API calls and outputting the raw responses including status codes.

## Files Created

- `test-model-apis.js` - JavaScript version with colored output
- `test-model-apis.ts` - TypeScript version (simpler)

## How to Run

### Option 1: Using Node.js (JavaScript)
```bash
cd zed_v1
node test-model-apis.js
```

### Option 2: Using TSX (TypeScript)
```bash
cd zed_v1
npx tsx test-model-apis.ts
```

## What It Tests

For each configured provider (OpenAI, Anthropic, Google):

1. **API Key Validation** - Checks if the API key format is valid
2. **Get Available Models** - Calls the models endpoint to fetch available models
3. **Send Message** - Sends a test message to the default model

## Output

The script outputs:

- ✅ **Success responses**: Status code 200, response time, response content
- ❌ **Error responses**: Status code, error message, raw error response body
- 📊 **Summary**: Success rate for all providers
- 📄 **JSON Report**: Detailed results saved to timestamped file

## Example Output

```
🚀 Model API Test Script
========================

🧪 Testing OPENAI Provider
🔑 API Key: sk-proj-...1234
📋 Test 1: API Key Validation
   Valid: ✅
📋 Test 2: Get Available Models
   Models Found: 15
📋 Test 3: Send Message
   Using Model: gpt-4o-mini
   Response Time: 1234ms
   Response Length: 67 characters

=== RAW API RESPONSE ===
Status Code: 200
Provider: openai
Model: gpt-4o-mini
Response Time: 1234ms
Response Length: 67 characters

--- Response Content ---
Hello! I received your test message. This is a brief response.
--- End Response ---

=== TEST SUMMARY ===
✅ OPENAI: SUCCESS (1234ms)
❌ ANTHROPIC: FAILED (401)
✅ GOOGLE: SUCCESS (892ms)

Total: 3, Successful: 2, Failed: 1
Success Rate: 66.7%
📄 Results saved to: model-test-results-2024-02-14T22-30-15.json
```

## Notes

- The script uses your existing API keys from `ApiKeysManager`
- 2-second delay between providers to avoid rate limiting
- All responses are saved to a timestamped JSON file for detailed analysis
- No changes are made to your app configuration

## Troubleshooting

If you get import errors:
1. Make sure you're in the `zed_v1` directory
2. For TypeScript: `npm install -g tsx` if not already installed
3. Check that the source files exist in `src/services/`

## Recent Fixes

- Fixed TypeScript interface implementations
- Added proper type safety with TestResult interface
- Resolved Promise and unknown type issues
- Mock implementations now properly implement all required methods
- Interactive API key prompts working correctly

The script is completely standalone and safe to run - it only reads your API keys and makes test API calls.
