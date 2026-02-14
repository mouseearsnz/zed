// Simple test script to verify model selection functionality
// Run this in the browser console to test

import { ApiKeysManager } from './services/api-keys-v2';
import { ModelFactoryV2 } from './services/model-factory-v2';
import { ModelProvider } from './types';

// Test 1: Check if providers are available
console.log('🧪 Test 1: Available providers');
const providers = ModelFactoryV2.getAvailableProviders();
console.log('Available providers:', providers);

// Test 2: Check default models
console.log('\n🧪 Test 2: Default models');
providers.forEach((provider: ModelProvider) => {
  const defaultModel = ModelFactoryV2.getProviderDefaultModel(provider);
  console.log(`${provider} default: ${defaultModel}`);
});

// Test 3: Check API key configuration
console.log('\n🧪 Test 3: API Key Configuration');
const configStatus = ApiKeysManager.getConfigurationStatus();
console.log('Configuration status:', configStatus);

// Test 4: Test model fetching for configured providers
console.log('\n🧪 Test 4: Model Fetching');
providers.forEach(async (provider: ModelProvider) => {
  if (configStatus[provider]) {
    console.log(`Testing ${provider} model fetching...`);
    try {
      const apiKey = ApiKeysManager.getApiKey(provider);
      const client = ModelFactoryV2.createClient(provider, apiKey);
      const models = await client.getAvailableModels(apiKey);
      console.log(`${provider} models:`, models);
    } catch (error) {
      console.error(`${provider} error:`, error);
    }
  } else {
    console.log(`${provider} not configured`);
  }
});

console.log('\n✅ Model selection test complete!');
