// Test the corrected NAME regex pattern
const correctedPattern = '(?:^|(?<=\s))(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)\\s+(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)(?=\s|$)';
const regex = new RegExp(correctedPattern, 'gi');

const testText = "Bobby McGee and Milly Blue";
console.log('Testing corrected pattern:', correctedPattern);
console.log('Text:', testText);

let match;
while ((match = regex.exec(testText)) !== null) {
  console.log(`Match: "${match[0]}" at ${match.index}-${match.index + match[0].length}`);
}

// Test with lookahead/behind
const lookAroundPattern = '(?<=^|\s)(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)\\s+(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)(?=\s|$)';
const lookAroundRegex = new RegExp(lookAroundPattern, 'gi');

console.log('\nTesting lookaround pattern:', lookAroundPattern);
while ((match = lookAroundRegex.exec(testText)) !== null) {
  console.log(`Match: "${match[0]}" at ${match.index}-${match.index + match[0].length}`);
}
