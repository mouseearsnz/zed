/**
 * Model Testing Script
 * Tests various OpenAI, Anthropic, and Google models to verify they work
 * 
 * Usage: node test-models.js <provider> <api-key>
 * Example: node test-models.js openai sk-...
 */

const testModels = {
  openai: [
    'gpt-4o',
    'gpt-4o-mini',
    'gpt-4-turbo',
    'gpt-4',
    'gpt-3.5-turbo',
    'o1-mini',
    'o1',
    // GPT-5 models - may not be available yet
    'gpt-5',
    'gpt-5-pro',
    'gpt-5-mini',
  ],
  anthropic: [
    'claude-3-7-sonnet-20250219',
    'claude-3-5-sonnet-20241022',
    'claude-3-5-haiku-20241022',
    'claude-3-opus-20240229',
  ],
  google: [
    'gemini-2.0-flash-exp',
    'gemini-1.5-pro',
    'gemini-1.5-flash',
  ]
};

async function testOpenAIModel(model, apiKey) {
  try {
    // Try chat completions endpoint first
    let endpoint = 'https://api.openai.com/v1/chat/completions';
    let requestBody = {
      model,
      messages: [{ role: 'user', content: 'Say "test successful" if you can read this.' }],
      max_tokens: 50,
    };

    // GPT-5 and o1 models use different endpoints/parameters
    if (model.startsWith('gpt-5') || model.startsWith('o1')) {
      endpoint = 'https://api.openai.com/v1/responses';
      requestBody = {
        model,
        input: [{ role: 'user', content: 'Say "test successful" if you can read this.' }],
        max_output_tokens: 50,
      };
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const error = await response.text();
      return { model, status: 'FAILED', error: `${response.status}: ${error.substring(0, 200)}` };
    }

    const data = await response.json();
    return { model, status: 'SUCCESS', response: data };
  } catch (error) {
    return { model, status: 'ERROR', error: error.message };
  }
}

async function testAnthropicModel(model, apiKey) {
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 50,
        messages: [{ role: 'user', content: 'Say "test successful" if you can read this.' }],
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      return { model, status: 'FAILED', error: `${response.status}: ${error.substring(0, 200)}` };
    }

    const data = await response.json();
    return { model, status: 'SUCCESS', response: data };
  } catch (error) {
    return { model, status: 'ERROR', error: error.message };
  }
}

async function testGoogleModel(model, apiKey) {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Say "test successful" if you can read this.' }] }],
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      return { model, status: 'FAILED', error: `${response.status}: ${error.substring(0, 200)}` };
    }

    const data = await response.json();
    return { model, status: 'SUCCESS', response: data };
  } catch (error) {
    return { model, status: 'ERROR', error: error.message };
  }
}

async function runTests() {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.log('Usage: node test-models.js <provider> <api-key>');
    console.log('Providers: openai, anthropic, google');
    process.exit(1);
  }

  const [provider, apiKey] = args;
  const models = testModels[provider];

  if (!models) {
    console.log(`Unknown provider: ${provider}`);
    console.log('Available providers:', Object.keys(testModels).join(', '));
    process.exit(1);
  }

  console.log(`\n🧪 Testing ${provider} models...\n`);

  const testFn = provider === 'openai' ? testOpenAIModel :
                 provider === 'anthropic' ? testAnthropicModel :
                 testGoogleModel;

  const results = [];
  for (const model of models) {
    console.log(`Testing ${model}...`);
    const result = await testFn(model, apiKey);
    results.push(result);
    
    if (result.status === 'SUCCESS') {
      console.log(`  ✅ ${model}: SUCCESS`);
    } else {
      console.log(`  ❌ ${model}: ${result.status}`);
      console.log(`     Error: ${result.error}`);
    }
  }

  console.log('\n📊 Summary:');
  console.log(`Total: ${results.length}`);
  console.log(`Success: ${results.filter(r => r.status === 'SUCCESS').length}`);
  console.log(`Failed: ${results.filter(r => r.status !== 'SUCCESS').length}`);

  console.log('\n✅ Working models:');
  results.filter(r => r.status === 'SUCCESS').forEach(r => console.log(`  - ${r.model}`));

  console.log('\n❌ Failed models:');
  results.filter(r => r.status !== 'SUCCESS').forEach(r => {
    console.log(`  - ${r.model}: ${r.error?.substring(0, 100)}`);
  });
}

runTests().catch(console.error);
