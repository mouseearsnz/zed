// Test the username regex pattern directly
const usernamePattern = '(?<!\\w)@[A-Za-z0-9_]{3,20}\\b';
const usernameRegex = new RegExp(usernamePattern, 'g');

const testCases = [
  '@bobby_dev',
  'Contact @bobby_dev for help',
  '@user',
  '@very_long_username_that_exceeds_limit',
  'no@symbol',
  '@invalid-char!'
];

console.log('Testing username pattern:', usernamePattern);
console.log('');

testCases.forEach(testCase => {
  console.log(`Testing: "${testCase}"`);
  const matches = [...testCase.matchAll(usernameRegex)];
  console.log(`Matches: ${matches.length}`);
  matches.forEach((match, i) => {
    console.log(`  ${i}: "${match[0]}" at index ${match.index}`);
  });
  console.log('');
});
