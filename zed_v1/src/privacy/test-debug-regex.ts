// Test the current NAME regex pattern
const currentPattern = '[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?\\s+(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)';
const regex = new RegExp(currentPattern, 'g');  // Case-sensitive

const testText = "Bobby McGee lives here. Bobby McGee works there";
console.log('Testing current pattern:', currentPattern);
console.log('Text:', testText);

let match;
while ((match = regex.exec(testText)) !== null) {
  console.log(`Match: "${match[0]}" at ${match.index}-${match.index + match[0].length}`);
}

// Test with "Bobby McGee and Milly Blue"
console.log('\nTesting with "Bobby McGee and Milly Blue":');
const testText2 = "Bobby McGee and Milly Blue";
const regex2 = new RegExp(currentPattern, 'g');

let match2;
while ((match2 = regex2.exec(testText2)) !== null) {
  console.log(`Match: "${match2[0]}" at ${match2.index}-${match2.index + match2[0].length}`);
}

// Test the pattern components
console.log('\nTesting pattern components:');
console.log('First name pattern: [A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?');
const firstNameRegex = new RegExp('[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?', 'g');
let firstNameMatch;
while ((firstNameMatch = firstNameRegex.exec(testText)) !== null) {
  console.log(`First name: "${firstNameMatch[0]}" at ${firstNameMatch.index}`);
}

console.log('Last name pattern: (?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)');
const lastNameRegex = new RegExp('[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+', 'g');
let lastNameMatch;
while ((lastNameMatch = lastNameRegex.exec(testText)) !== null) {
  console.log(`Last name: "${lastNameMatch[0]}" at ${lastNameMatch.index}`);
}
