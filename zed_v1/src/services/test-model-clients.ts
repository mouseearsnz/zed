/**
 * Test file demonstrating the new model client architecture
 * This file shows how to use the V2 model clients
 */

import { ModelFactoryV2 } from './model-factory-v2';

export async function testModelClients() {
  console.log('Testing Model Client Architecture V2...\n');

  // Test 1: Provider Information
  console.log('=== Provider Information ===');
  const providers = ModelFactoryV2.getAvailableProviders();
  console.log('Available providers:', providers);

  providers.forEach(provider => {
    const displayName = ModelFactoryV2.getProviderDisplayName(provider);
    const defaultModel = ModelFactoryV2.getProviderDefaultModel(provider);
    console.log(`${provider}: ${displayName} (${defaultModel})`);
  });

  // Test 2: Client Creation
  console.log('\n=== Client Creation ===');
  const testKeys = {
    openai: 'sk-test-key-1234567890',
    anthropic: 'sk-ant-test-key-1234567890',
    google: 'test-key-1234567890'
  };

  const clients = providers.map(provider => 
    ModelFactoryV2.createClient(provider, testKeys[provider])
  );

  console.log('Created clients for all providers');

  // Test 3: Message Sending
  console.log('\n=== Message Sending (Mock) ===');
  const testMessage = [{ content: 'Hello, how are you?' }];

  for (const client of clients) {
    try {
      console.log(`Testing ${client.getDisplayName()}...`);
      const response = await client.sendMessage(testMessage, 'dummy-key');
      console.log(`✅ ${client.getDisplayName()}: ${response.substring(0, 50)}...`);
    } catch (error) {
      console.log(`❌ ${client.getDisplayName()}: ${error}`);
    }
  }

  console.log('\n✅ Model Client Architecture V2 test completed');
}

// Export for use in development/debugging
export { ModelFactoryV2 };
