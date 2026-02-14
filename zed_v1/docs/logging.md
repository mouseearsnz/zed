# Logging System Documentation

## Overview

This application uses a structured logging system with levels, namespaces, and localStorage controls to provide comprehensive debugging capabilities while keeping the console clean by default.

## Features

- **Log Levels**: `error`, `warn`, `info`, `debug`
- **Namespaces**: Organized by feature/module (e.g., `model:init`, `api:openai`, `storage:project`)
- **LocalStorage Controls**: Enable/disable logging via browser localStorage
- **Default OFF**: Only errors are shown by default
- **Structured Output**: Consistent formatting with timestamps and metadata

## Enabling Debug Logging

### Quick Start

Open browser console and set the debug flag:

```javascript
// Enable all debug logging
localStorage.setItem('debug', '*')

// Enable specific namespaces
localStorage.setItem('debug', 'model:init,api:openai,storage:project')

// Enable specific levels for all namespaces
localStorage.setItem('debug', '*:debug')

// Mixed configuration
localStorage.setItem('debug', 'model:init:debug,api:openai:info,storage:project:warn,*:error')
```

### Debug Flag Format

```
debug = namespace1[:level1],namespace2[:level2],...
```

**Examples:**
- `*` - Enable all namespaces at debug level
- `model:init` - Enable model:init namespace at default level (info)
- `api:openai:debug` - Enable OpenAI API logs at debug level
- `*:error` - Show only errors from all namespaces
- `model:init:debug,api:*:info` - Model init at debug, all API at info

## Available Namespaces

### Model Management
- `model:init` - Model initialization and selection
- `model:fetch` - Model fetching from APIs

### API Clients  
- `api:openai` - OpenAI API requests and responses
- `api:anthropic` - Anthropic API requests and responses  
- `api:google` - Google Gemini API requests and responses

### Storage
- `storage:project` - Project storage operations and state changes

### UI Rendering
- `ui:render` - Component rendering summaries (counts, last IDs)

### Wildcard
- `*` - All namespaces

## Log Levels

| Level | Priority | Use Case |
|-------|----------|----------|
| `error` | 0 | Critical errors, API failures |
| `warn` | 1 | Warnings, deprecated usage |
| `info` | 2 | Important events, API responses |
| `debug` | 3 | Detailed debugging, request payloads |

## Usage in Code

```typescript
import { logger } from '../utils/logger';

// Basic logging
logger.error('api:openai', 'Request failed', { status: 500 });
logger.info('model:init', 'Models loaded', { count: 5 });
logger.debug('storage:project', 'State changed', { projects: 3 });

// Convenience methods
logger.renderSummary('ChatArea', 25, 'msg_123');
logger.apiCall('openai', '/v1/chat/completions', 'POST', 200);
```

## Log Output Format

```
[HH:mm:ss] namespace LEVEL message {metadata}
```

**Examples:**
```
[14:23:45] model:init INFO Starting model selection initialization
[14:23:46] api:openai DEBUG Sending request to OpenAI {model: "gpt-3.5-turbo"}
[14:23:47] api:openai INFO Received API response {status: 200, choices: 1}
[14:23:48] ui:render INFO ProjectChatArea rendered {itemCount: 25, lastId: "msg_123..."}
```

## Configuration Examples

### Development Mode
```javascript
localStorage.setItem('debug', '*:debug')
```
Shows everything including detailed request payloads.

### API Debugging
```javascript
localStorage.setItem('debug', 'api:*:debug,model:fetch:debug')
```
Focus on API calls and model fetching.

### Production Support
```javascript
localStorage.setItem('debug', '*:error,storage:project:warn')
```
Only show errors and storage warnings.

### Model Issues
```javascript
localStorage.setItem('debug', 'model:init:debug,model:fetch:info')
```
Debug model initialization and fetching.

## Resetting Configuration

```javascript
// Clear all debug logging
localStorage.removeItem('debug')

// Reload page to apply changes
location.reload()
```

## Best Practices

1. **Use Appropriate Levels**: 
   - `error` for failures that affect functionality
   - `warn` for potential issues
   - `info` for important events
   - `debug` for detailed troubleshooting

2. **Choose Good Namespaces**: 
   - Be specific (`api:openai` vs just `api`)
   - Follow the `feature:action` pattern
   - Use existing namespaces when possible

3. **Structure Metadata**: 
   - Include relevant context (IDs, counts, status)
   - Keep objects small and focused
   - Avoid logging sensitive data

4. **Performance**: 
   - Logging is disabled by default
   - Enable only what you need for debugging
   - Disable when done troubleshooting

## Troubleshooting

### No logs appearing?
1. Check localStorage debug flag is set
2. Verify namespace and level configuration
3. Ensure page is reloaded after changing localStorage

### Too many logs?
1. Be more specific with namespaces
2. Use higher log levels (info instead of debug)
3. Clear debug flag: `localStorage.removeItem('debug')`

### Missing specific logs?
1. Check if namespace is enabled
2. Verify log level is high enough
3. Look for typos in namespace names

## Implementation Notes

- Logger is a singleton - import and use anywhere
- Configuration is loaded from localStorage on first use
- Log filtering happens client-side for performance
- Timestamps are in local browser timezone
- Large objects are automatically truncated to prevent console spam
