# Manual Test: Pastel Candy Color-Coded Privacy Scrubber Highlighting

This document tests the new pastel candy color system for privacy scrubber redactions, where each privacy type gets its own unique color.

## Test Files to Use

Use the existing test files in this directory:
- **secrets.txt** - Contains all types of sensitive information
- **emails.csv** - Contains email addresses
- **sample.txt** - Contains personal names
- **sample.json** - May contain file paths or API keys

## Expected Pastel Candy Colors

### API Keys & Tokens - Soft Pink 🌸
- **Types**: API_KEY, BEARER_TOKEN
- **Color**: Soft pink (#fce7f3) with darker pink border (#fbcfe8)
- **Appearance**: Subtle underline + pink highlight

### Authentication - Soft Purple 💜
- **Types**: PASSWORD, TWO_FA_CODE
- **Color**: Soft purple (#f3e8ff) with lavender border (#e0e7ff)
- **Appearance**: Subtle underline + purple highlight

### Financial - Gentle Peach 🍑
- **Types**: CREDIT_CARD, BANK_ACCOUNT, IRD_NUMBER, PASSPORT, PAYMENT_REF
- **Color**: Gentle peach (#ffedd5) with orange border (#fed7aa)
- **Appearance**: Subtle underline + peach highlight

### Keys & Crypto - Warm Lavender 💜
- **Types**: PRIVATE_KEY, SSH_PRIVATE_KEY
- **Color**: Warm lavender (#ede9fe) with purple border (#ddd6fe)
- **Appearance**: Subtle underline + lavender highlight

### Network & Tech - Soft Blue 💙
- **Types**: IP_ADDRESS, MAC_ADDRESS, HOSTNAME, FILE_PATH
- **Color**: Soft blue (#dbeafe) with darker blue border (#bfdbfe)
- **Appearance**: Subtle underline + blue highlight

### Contact Info - Soft Green 💚
- **Types**: EMAIL, PHONE
- **Color**: Soft green (#dcfce7) with mint border (#bbf7d0)
- **Appearance**: Subtle underline + green highlight

### Personal Info - Coral 🪸
- **Types**: NAME, ID_NUMBER, USERNAME, ADDRESS
- **Color**: Coral (#ffede5) with darker coral border (#fca5a5)
- **Appearance**: Subtle underline + coral highlight

## Manual Test Checklist

### 1. Basic Color Coding Verification
1. **Upload secrets.txt** and type a message
   - Verify API keys appear in **soft pink** highlighting
   - Verify passwords appear in **soft purple** highlighting
   - Verify credit cards appear in **gentle peach** highlighting
   - Verify emails appear in **soft green** highlighting
   - Verify names appear in **coral** highlighting
   - Verify emails appear in **soft green** highlighting

2. **Upload emails.csv** and type a message
   - Verify all emails appear in **soft green** highlighting
   - Verify no other colors appear

3. **Hover over redactions**
   - Tooltip should show: "Email Address: john@example.com"
   - Tooltip should show: "API Key: sk-1234567890"
   - Tooltip should show: "Credit Card: 4111-1111-1111-1111"

### 2. Privacy Legend Verification
1. **Legend should appear** when redactions are present
2. **Legend shows all detected types** with correct pastel colors
3. **Toggle visibility** works for each type
4. **"Show All" button** resets all visibility to true
5. **Color chips** in legend match highlighting colors

### 3. Accessibility Verification
1. **Color contrast** remains readable on all backgrounds
2. **Dotted underline** provides visual indicator without relying solely on color
3. **Tooltips are keyboard accessible** and can be read by screen readers
4. **Text remains selectable** even with redactions

### 4. Dark Mode Support
1. **Colors adapt** properly in dark mode (darker backgrounds, lighter text)
2. **Contrast remains good** in both light and dark modes
3. **Tooltips remain readable** in dark mode

### 5. Formatting Preservation
1. **Paragraphs and line breaks** - should be preserved in the sanitized message
2. **Multiple spaces** - should be maintained between words
3. **Indented text** - should keep original indentation
4. **Redaction tokens** - should not wrap across lines
5. **Mixed content** - paragraphs with redactions should maintain structure

### 6. Edge Cases
1. **Multiple same-type redactions** - all should have same pastel color
2. **Mixed types in one message** - different pastel colors should be distinct
3. **No redactions** - should not show legend
4. **Very long redactions** - tooltips should handle long text gracefully

### 7. Preview Reopen Functionality
1. **Click out of preview** - should close the modal
2. **Click "Scrub" button again** - should reopen the preview modal
3. **Same text content** - should reuse existing scrubber result
4. **Modified text** - should re-scrub and show new preview
5. **Preview state persistence** - should remember redactions when reopening

## Expected UI Elements

### RedactionHighlighter Component
- Redacted text shows as: `[API_KEY_1]`, `[EMAIL_1]`, etc.
- Each privacy type has unique pastel color
- Dotted underline for accessibility
- Tooltip shows: "Email Address: john@example.com"
- **Preserves original formatting** (paragraphs, line breaks, spacing)
- Redaction tokens don't wrap across lines

### RedactionSummary Component  
- Groups by privacy type with pastel color chips
- Shows count per type: "Email Address: 3 times"
- Sample tokens show correct pastel colors

### PrivacyLegend Component
- Lists all detected privacy types with pastel color chips
- Toggle visibility per type
- Pastel color reference guide

## CSS Variables Verification

Check browser dev tools to ensure pastel color variables are applied:
```css
.privacy-type-EMAIL {
  background: var(--privacy-EMAIL-bg); /* #dcfce7 */
  border-color: var(--privacy-EMAIL-border); /* #bbf7d0 */ 
  color: var(--privacy-EMAIL-text); /* #166534 */
}
```

## Troubleshooting

### Colors Not Showing
1. Check RedactionColors.css is imported in RedactionHighlighter.tsx
2. Verify CSS variables are defined correctly
3. Check browser dev tools for applied styles

### Tooltips Not Working
1. Verify hover state is working
2. Check z-index and positioning
3. Ensure parent element has `relative` positioning

### Legend Not Appearing
1. Verify PrivacyLegend component is imported and used
2. Check if spans array is passed correctly
3. Verify component renders when spans exist

## Success Criteria

✅ **Each privacy type shows unique pastel color**
✅ **Tooltips show type and original text**  
✅ **Legend appears and shows all detected types with pastel colors**
✅ **Accessibility features work (underline, contrast, keyboard)**
✅ **Performance remains smooth with many redactions**
✅ **CSS variables work in both light and dark modes**
✅ **Pastel candy colors are visually distinct but not overwhelming**
✅ **Original formatting is preserved (paragraphs, line breaks, spacing)**
✅ **Redaction tokens don't wrap across lines**
✅ **Preview can be reopened by clicking "Scrub" button after closing**
