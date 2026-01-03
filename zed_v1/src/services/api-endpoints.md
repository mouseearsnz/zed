# API Endpoints Documentation

## Overview

This document outlines the API endpoints and integration points for the Zed v1 model client architecture.

## Model Client Architecture

### V2 Implementation Structure

```
src/services/model-clients/
├── internal.ts              # Shared interface and base class
├── openai-client-v2.ts      # OpenAI implementation
├── anthropic-client-v2.ts   # Anthropic implementation  
└── google-client-v2.ts        # Google implementation
```

### Model Factory V2

- **Location**: `src/services/model-factory-v2.ts`
- **Purpose**: Create and manage model client instances
- **Features**:
  - Client caching by API key
  - Provider validation
  - Display name mapping
  - Default model mapping

## API Integration Points

### 1. Client Creation

```typescript
import { ModelFactoryV2 } from './services/model-factory-v2';

// Create client instance
const client = ModelFactoryV2.createClient('openai', apiKey);
```

### 2. Message Sending

```typescript
// Send message with context
const response = await client.sendMessage(messages, apiKey);
```

### 3. Provider Information

```typescript
// Get available providers
const providers = ModelFactoryV2.getAvailableProviders();

// Get display name
const displayName = ModelFactoryV2.getProviderDisplayName('openai'); // "OpenAI"

// Get default model
const defaultModel = ModelFactoryV2.getProviderDefaultModel('openai'); // "gpt-3.5-turbo"
```

## Real API Endpoints (Future Implementation)

### OpenAI Chat Completions API

**Endpoint**: `https://api.openai.com/v1/chat/completions`

**Headers**:
```
Authorization: Bearer ${apiKey}
Content-Type: application/json
```

**Request Body**:
```json
{
  "model": "gpt-3.5-turbo",
  "messages": [...],
  "temperature": 0.7,
  "max_tokens": 4000
}
```

### Anthropic Messages API

**Endpoint**: `https://api.anthropic.com/v1/messages`

**Headers**:
```
x-api-key: ${apiKey}
Content-Type: application/json
anthropic-version: 2023-06-01
```

**Request Body**:
```json
{
  "model": "claude-3-sonnet-20240229",
  "messages": [...],
  "max_tokens": 4000
}
```

### Google Gemini API

**Endpoint**: `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent`

**Headers**:
```
Content-Type: application/json
```

**Request Body**:
```json
{
  "contents": [{
    "parts": [{
      "text": "${prompt}"
    }]
  }],
  "generationConfig": {
    "temperature": 0.7,
    "maxOutputTokens": 4000
  }
}
```

## Integration Strategy

### Phase 1: Mock Implementation (Current)
- All clients return mock responses
- Simulate API delays and errors
- Perfect for UI development and testing
- No real API calls

### Phase 2: Real API Integration (Future)
- Replace mock responses with actual HTTP requests
- Use fetch() or axios for API calls
- Implement proper error handling and retry logic
- Add rate limiting and quota management

### Phase 3: Advanced Features
- Streaming responses
- Function calling
- Image generation
- File uploads
- Custom model parameters

## Security Considerations

### API Key Storage
- Keys stored locally using encrypted localStorage
- Never transmitted to third parties
- User-controlled encryption/decryption

### Network Security
- All API calls over HTTPS
- Certificate pinning for production
- Request/response validation

## Testing Strategy

### Mock Testing
```typescript
// Test with mock factory
import { ModelFactoryV2 } from './services/model-factory-v2';

// Clear cache for clean testing
ModelFactoryV2.clearClients();

// Test client creation
const openaiClient = ModelFactoryV2.createClient('openai', 'sk-test-key');
const anthropicClient = ModelFactoryV2.createClient('anthropic', 'sk-ant-test-key');

// Test message sending
const response1 = await openaiClient.sendMessage([{content: 'Hello'}], 'sk-test-key');
const response2 = await anthropicClient.sendMessage([{content: 'Hello'}], 'sk-ant-test-key');
```

### Real API Testing
```typescript
// Integration tests would use real API keys
// Test error handling, rate limits, edge cases
```

## Migration Path

### From V1 to V2
1. Replace old client files with new implementations
2. Update ModelFactory import in components
3. Test all provider integrations
4. Update documentation

### Backward Compatibility
- V1 clients remain functional during transition
- Gradual migration of UI to use V2 factory
- Feature flags for A/B testing if needed
