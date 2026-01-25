// Test a simpler NAME regex pattern
const simplePattern = '[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?\\s+(?:[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)';
const regex = new RegExp(simplePattern, 'gi');

const testText = "Bobby McGee and Milly Blue";
console.log('Testing simple pattern:', simplePattern);
console.log('Text:', testText);

let match;
while ((match = regex.exec(testText)) !== null) {
  console.log(`Match: "${match[0]}" at ${match.index}-${match.index + match[0].length}`);
}

// Test with boundary checking in code instead of regex
console.log('\nTesting with manual boundary checking:');
const manualRegex = new RegExp(simplePattern, 'gi');
let manualMatch;
while ((manualMatch = manualRegex.exec(testText)) !== null) {
  const matchedText = manualMatch[0];
  const start = manualMatch.index;
  const end = start + matchedText.length;
  
  // Check boundaries manually
  const before = start > 0 ? testText[start - 1] : '';
  const after = end < testText.length ? testText[end] : '';
  
  const isWordCharBefore = /[a-zA-Z0-9_]/.test(before);
  const isWordCharAfter = /[a-zA-Z0-9_]/.test(after);
  
  const isValidBoundary = !isWordCharBefore && !isWordCharAfter;
  
  console.log(`Match: "${matchedText}" at ${start}-${end}, before="${before}", after="${after}", valid=${isValidBoundary}`);
}
