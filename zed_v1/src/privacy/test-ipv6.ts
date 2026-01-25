// Test IPv6 regex pattern
const ipv6Pattern = '\\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}\\b|\\b[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}\\b|\\b::(?::[0-9a-fA-F]{1,4}){1,7}\\b|\\b::[0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{1,4}){0,6}\\b|\\b::[0-9a-fA-F]{1,4}\\b|^::1\\b|\\b::\\b';
const ipv6Regex = new RegExp(ipv6Pattern, 'g');

const ipv6TestCases = [
  '2001:db8::1',
  '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
  'fe80::1',
  '::1',
  '2001:db8:85a3::8a2e:370:7334',
  'invalid ipv6',
  '192.168.1.1' // should not match
];

console.log('Testing IPv6 pattern:', ipv6Pattern);
console.log('');

ipv6TestCases.forEach(testCase => {
  console.log(`Testing: "${testCase}"`);
  const matches = [...testCase.matchAll(ipv6Regex)];
  console.log(`Matches: ${matches.length}`);
  matches.forEach((match, i) => {
    console.log(`  ${i}: "${match[0]}" at index ${match.index}`);
  });
  console.log('');
});
