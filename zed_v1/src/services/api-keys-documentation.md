# API Keys Management System

## Overview

The API Keys Management System provides secure local storage and configuration for AI provider API keys. This system is designed with privacy and security in mind, storing keys locally with encryption.

## Architecture

### Core Components

1. **`api-keys-v2.ts`** - Core API keys management
   - `ApiKeysManager` class for storage and validation
   - Encrypted localStorage storage (MVP)
   - TODO: OS keychain migration for production

2. **`ApiKeysModal.tsx`** - Settings UI
   - Modal interface for key configuration
   - Real-time validation and status indicators
   - Secure input fields with show/hide toggle

3. **`useApiKeys.ts`** - React hook
   - State management for API keys
   - Real-time updates across components
   - Storage change listeners

4. **`TopBar-v2.tsx`** - Updated top bar
   - Model selector with configuration status
   - API Keys button and modal trigger
   - Status indicators (✅ configured / ⚠️ not configured)

## Security Implementation

### Current (MVP)
- **Storage**: Encrypted localStorage using base64 encoding
- **Validation**: Provider-specific key format validation
- **Privacy**: Keys never transmitted to third parties
- **Local Only**: All storage is client-side only

### Production (TODO)
- **OS Keychain**: Migrate to system keychain storage
- **Proper Encryption**: Replace base64 with AES encryption
- **Certificate Pinning**: Secure API communication
- **Memory Protection**: Secure in-memory key handling

## Provider Configuration

### OpenAI
- **Key Format**: Starts with `sk-`, minimum 20 characters
- **API Endpoint**: `https://api.openai.com/v1/chat/completions`
- **Default Model**: `gpt-3.5-turbo`

### Anthropic
- **Key Format**: Starts with `sk-ant-`, minimum 20 characters
- **API Endpoint**: `https://api.anthropic.com/v1/messages`
- **Default Model**: `claude-3-sonnet-20240229`

### Google
- **Key Format**: Minimum 10 characters
- **API Endpoint**: `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent`
- **Default Model**: `gemini-pro`

## Usage Examples

### Basic API Key Management

```typescript
import { ApiKeysManager } from './services/api-keys-v2';

// Check if provider is configured
const isOpenAIConfigured = ApiKeysManager.isConfigured('openai');

// Get API key
const openaiKey = ApiKeysManager.getApiKey('openai');

// Update API key
ApiKeysManager.updateApiKey('openai', 'sk-new-key-here');

// Get configuration status for all providers
const status = ApiKeysManager.getConfigurationStatus();
// { openai: true, anthropic: false, google: true }
```

### React Hook Usage

```typescript
import { useApiKeys } from './hooks/useApiKeys';

function MyComponent() {
  const { 
    apiKeys, 
    configurationStatus, 
    isConfigured, 
    updateApiKey 
  } = useApiKeys();

  const handleKeyUpdate = (provider: ModelProvider, key: string) => {
    updateApiKey(provider, key);
  };

  return (
    <div>
      {isConfigured('openai') ? '✅ OpenAI Ready' : '⚠️ OpenAI Not Configured'}
    </div>
  );
}
```

### Modal Integration

```typescript
import { ApiKeysModal } from './components/ApiKeysModal';

function App() {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <div>
      <button onClick={() => setIsModalOpen(true)}>
        Configure API Keys
      </button>
      
      <ApiKeysModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}
```

## Data Structure

### ApiKeyConfig Interface

```typescript
interface ApiKeyConfig {
  provider: ModelProvider;
  key: string;
  isConfigured: boolean;
  lastValidated?: Date;
}
```

### ApiKeysState Interface

```typescript
interface ApiKeysState {
  openai: ApiKeyConfig;
  anthropic: ApiKeyConfig;
  google: ApiKeyConfig;
}
```

## Storage Format

### Encrypted Storage (MVP)
- **Key**: `zed_api_keys_v2`
- **Format**: Base64 encoded JSON string
- **Content**: Serialized `ApiKeysState` object

### Example Stored Data
```json
{
  "openai": {
    "provider": "openai",
    "key": "sk-actual-key-here",
    "isConfigured": true,
    "lastValidated": "2026-01-03T04:52:00.000Z"
  },
  "anthropic": {
    "provider": "anthropic",
    "key": "",
    "isConfigured": false
  },
  "google": {
    "provider": "google",
    "key": "google-api-key",
    "isConfigured": true,
    "lastValidated": "2026-01-03T04:52:00.000Z"
  }
}
```

## Validation Rules

### OpenAI Keys
- Must start with `sk-`
- Minimum length: 20 characters
- Example: `sk-1234567890abcdef...`

### Anthropic Keys
- Must start with `sk-ant-`
- Minimum length: 20 characters
- Example: `sk-ant-api03-1234567890abcdef...`

### Google Keys
- Minimum length: 10 characters
- No specific prefix required
- Example: `AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz123456`

## Error Handling

### Common Errors
- **Invalid Format**: Key doesn't match provider requirements
- **Storage Error**: Failed to save/load from localStorage
- **Encryption Error**: Failed to encrypt/decrypt data

### Error Messages
- `"OpenAI keys must start with 'sk-' and be at least 20 characters"`
- `"Failed to securely save API keys"`
- `"Failed to decrypt API keys"`

## Migration Path

### From V1 to V2
1. ✅ New API keys manager implemented
2. ✅ Encrypted storage (MVP)
3. ✅ React hook for state management
4. ✅ Modal UI for configuration
5. 🔄 UI integration with TopBar
6. 🔄 Testing and validation

### From MVP to Production
1. 🔄 Replace base64 with proper encryption
2. 🔄 Migrate to OS keychain storage
3. 🔄 Add certificate pinning
4. 🔄 Implement secure memory handling
5. 🔄 Add audit logging

## Security Considerations

### Current Limitations (MVP)
- **Base64 Encoding**: Not true encryption, just obfuscation
- **localStorage**: Vulnerable to XSS attacks
- **Memory**: Keys exist in JavaScript memory

### Production Improvements
- **OS Keychain**: System-level secure storage
- **AES Encryption**: Proper cryptographic protection
- **Memory Protection**: Secure key handling
- **Audit Trail**: Log key access and changes

## Testing

### Unit Tests
```typescript
// Test API key validation
expect(ApiKeysManager.validateApiKeyFormat('openai', 'sk-test-key')).toBe(true);
expect(ApiKeysManager.validateApiKeyFormat('openai', 'invalid-key')).toBe(false);

// Test storage
ApiKeysManager.updateApiKey('openai', 'sk-test-key');
expect(ApiKeysManager.isConfigured('openai')).toBe(true);
```

### Integration Tests
```typescript
// Test modal interaction
render(<ApiKeysModal isOpen={true} />);
fireEvent.change(screen.getByLabelText('OpenAI'), { target: { value: 'sk-test-key' } });
fireEvent.click(screen.getByText('Save Keys'));
expect(ApiKeysManager.isConfigured('openai')).toBe(true);
```

## Future Enhancements

1. **Key Rotation**: Automatic key rotation support
2. **Multi-Profile**: Multiple API key sets per provider
3. **Usage Tracking**: Monitor API usage and quotas
4. **Rate Limiting**: Built-in rate limit protection
5. **Audit Logs**: Track key access and changes
