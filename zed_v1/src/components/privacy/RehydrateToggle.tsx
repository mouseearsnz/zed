interface RehydrateToggleProps {
  isRehydrated: boolean;
  onToggle: () => void;
}

// Local-only control: toggles whether placeholders like [EMAIL_1] are shown with
// their original values (restored from the local redaction map) or left redacted.
// Clicking this never triggers a network call and never changes what was already
// sent to the AI provider - it only changes how the received response is displayed
// in this session. See src/privacy/rehydrate.ts for the replacement logic.
export function RehydrateToggle({ isRehydrated, onToggle }: RehydrateToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title="Restores sensitive values locally. Never sent to the AI provider."
      className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors border ${
        isRehydrated
          ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 border-amber-300'
          : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border-blue-200'
      }`}
    >
      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
      </svg>
      {isRehydrated ? 'Redact' : 'Rehydrate'}
    </button>
  );
}
