// Test the simplified NAME regex pattern
const simplifiedPattern = '[A-Z][a-z]+\\s+(?:[A-Z][a-z]+|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\\\'[A-Z][a-z]+)';
const regex = new RegExp(simplifiedPattern, 'g');  // Case-sensitive

const testText = "Bobby McGee lives here. Bobby McGee works there";
console.log('Testing simplified pattern:', simplifiedPattern);
console.log('Text:', testText);

let match;
while ((match = regex.exec(testText)) !== null) {
  console.log(`Match: "${match[0]}" at ${match.index}-${match.index + match[0].length}`);
}

// Test step by step
console.log('\nStep by step analysis:');
console.log('Looking for: [A-Z][a-z]+ (first name)');
const firstNameRegex = /[A-Z][a-z]+/g;
let firstNameMatch;
while ((firstNameMatch = firstNameRegex.exec(testText)) !== null) {
  console.log(`First name candidate: "${firstNameMatch[0]}" at ${firstNameMatch.index}`);
  
  // Check what comes after
  const afterIndex = firstNameMatch.index + firstNameMatch[0].length;
  if (afterIndex < testText.length && testText[afterIndex] === ' ') {
    console.log(`  Found space at position ${afterIndex}`);
    
    // Look for last name starting at afterIndex + 1
    const lastNameStart = afterIndex + 1;
    const lastNamePattern = /(?:[A-Z][a-z]+|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O\'[A-Z][a-z]+)/g;
    lastNamePattern.lastIndex = lastNameStart; // Set starting position
    const lastNameMatch = lastNamePattern.exec(testText);
    
    if (lastNameMatch && lastNameMatch.index === lastNameStart) {
      console.log(`  Found last name: "${lastNameMatch[0]}" at ${lastNameMatch.index}-${lastNameMatch.index + lastNameMatch[0].length}`);
      console.log(`  Full name would be: "${firstNameMatch[0]} ${lastNameMatch[0]}"`);
    }
  }
}
