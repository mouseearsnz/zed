// Test the NAME regex pattern
const namePattern = '\\b(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)\\s+(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)\\b';
const regex = new RegExp(namePattern, 'gi');

const testText = "Bobby McGee and Milly Blue";
console.log('Testing pattern:', namePattern);
console.log('Text:', testText);

let match;
while ((match = regex.exec(testText)) !== null) {
  console.log(`Match: "${match[0]}" at ${match.index}-${match.index + match[0].length}`);
}

// Test without the leading \b
const relaxedPattern = '(?:^|\\s)(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)\\s+(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)(?=\\s|$)';
const relaxedRegex = new RegExp(relaxedPattern, 'gi');

console.log('\nTesting relaxed pattern:', relaxedPattern);
while ((match = relaxedRegex.exec(testText)) !== null) {
  console.log(`Match: "${match[0]}" at ${match.index}-${match.index + match[0].length}`);
}
