// Test the updated NAME regex pattern
const updatedPattern = '(?:[A-Z][a-z]+|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)(?:[\\\'\\-][A-Z][a-z]+)?\\s+(?:[A-Z][a-z]+|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)(?:[\\\'\\-][A-Z][a-z]+)?';
const regex = new RegExp(updatedPattern, 'g');  // Case-sensitive

const testText = "Bobby McGee lives here. Bobby McGee works there";
console.log('Testing updated pattern:', updatedPattern);
console.log('Text:', testText);

let match;
while ((match = regex.exec(testText)) !== null) {
  console.log(`Match: "${match[0]}" at ${match.index}-${match.index + match[0].length}`);
}

// Test with "Bobby McGee and Milly Blue"
console.log('\nTesting with "Bobby McGee and Milly Blue":');
const testText2 = "Bobby McGee and Milly Blue";
const regex2 = new RegExp(updatedPattern, 'g');

let match2;
while ((match2 = regex2.exec(testText2)) !== null) {
  console.log(`Match: "${match2[0]}" at ${match2.index}-${match2.index + match2[0].length}`);
}

// Test individual components
console.log('\nTesting "McGee" specifically:');
const mcgeeRegex = new RegExp('Mc[A-Z][a-z]+', 'g');
let mcgeeMatch;
while ((mcgeeMatch = mcgeeRegex.exec("McGee")) !== null) {
  console.log(`McGee match: "${mcgeeMatch[0]}" at ${mcgeeMatch.index}`);
}
