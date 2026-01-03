# Model Client Architecture V2

## Overview

This directory contains the new model client architecture for Zed v1, providing a clean, extensible interface for multiple AI providers.

## Architecture

### Core Components

1. **`internal.ts`** - Shared interface and base class
   - `ModelClient` interface - Contract all providers must follow
   - `BaseModelClient` abstract class - Common functionality

2. **Provider Implementations**
   - `openai-client-v2.ts` - OpenAI GPT models
   - `anthropic-client-v2.ts` - Anthropic Claude models  
   - `google-client-v2.ts` - Google Gemini models

3. **Factory Pattern**
   - `model-factory-v2.ts` - Creates and manages client instances
   - Client caching by API key
   - Provider validation and metadata

4. **Documentation & Testing**
   - `api-endpoints.md` - Real API integration documentation
   - `test-model-clients.ts` - Development testing utilities

## Key Features

### ✅ Implemented (V2)
- **Shared Interface**: All providers follow the same contract
- **Mock Responses**: Development-ready with fake responses
- **API Key Validation**: Provider-specific key format validation
- **Client Caching**: Efficient instance management
- **Error Handling**: Consistent error reporting
- **Extensible**: Easy to add new providers

### 🔄 Ready for Real API Integration
- **OpenAI**: Chat Completions API endpoint documented
- **Anthropic**: Messages API endpoint documented  
- **Google**: Gemini API endpoint documented
- **HTTP Client**: Ready for fetch/axios integration
- **Security**: HTTPS, certificate pinning planned

## Usage

### Basic Usage

```typescript
import { ModelFactoryV2 } from './services/model-factory-v2';

// Create client
const client = ModelFactoryV2.createClient('openai', apiKey);

// Send message
const response = await client.sendMessage(messages, apiKey);
```

### Provider Information

```typescript
// Get available providers
const providers = ModelFactoryV2.getAvailableProviders();

// Get display name
const name = ModelFactoryV2.getProviderDisplayName('openai'); // "OpenAI"

// Get default model
const model = ModelFactoryV2.getProviderDefaultModel('openai'); // "gpt-3.5-turbo"
```

## Development

### Testing

```typescript
import { testModelClients } from './services/test-model-clients';

// Run development tests
testModelClients();
```

### Adding New Providers

1. Create new client class extending `BaseModelClient`
2. Implement required methods (`sendMessage`, `validateApiKey`, etc.)
3. Add to `ModelFactoryV2.createClient()` switch statement
4. Update `getAvailableProviders()` if needed

## Migration Path

### From V1 to V2
1. ✅ New client architecture implemented
2. 🔄 Update UI components to use `ModelFactoryV2`
3. 🔄 Replace mock responses with real API calls
4. 🔄 Add advanced features (streaming, function calling)

## Security

- **API Keys**: Stored locally, encrypted
- **Network**: HTTPS only, certificate pinning planned
- **Validation**: Provider-specific key format checking
- **Privacy**: No telemetry or analytics

## Next Steps

1. **UI Integration**: Wire up TopBar model selector
2. **Real APIs**: Replace mock responses with HTTP calls
3. **Advanced Features**: Streaming, rate limiting, retry logic
4. **Testing**: Comprehensive unit and integration tests
