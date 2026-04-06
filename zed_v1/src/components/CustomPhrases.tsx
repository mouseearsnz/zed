import React, { useState, useCallback, useEffect, useRef } from 'react';
import { PrivacyStorageManager } from '../privacy/storage';
import { CustomPhraseRule, generateNextCustomName, MatchType, CANDY_COLORS, getCandyColor } from '../privacy/types';

// ─── Types ───────────────────────────────────────────────────────────────────

interface FormState {
  phrase: string;
  name: string;
  color: string;
  matchType: MatchType;
}

const MATCH_TYPE_LABELS: Record<MatchType, string> = {
  ci: 'Case insensitive',
  exact: 'Exact',
  whole_word: 'Whole word',
  regex: 'Regex',
};

// ─── ColorPicker ─────────────────────────────────────────────────────────────

function ColorPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {CANDY_COLORS.map(c => {
        const selected = value === c.id;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(c.id)}
            title={c.label}
            className="w-5 h-5 rounded-full transition-transform hover:scale-125 focus:outline-none"
            style={{
              background: c.bg,
              border: selected ? `2px solid ${c.text}` : `2px solid ${c.border}`,
              boxShadow: selected ? `0 0 0 1px ${c.text}` : 'none',
              transform: selected ? 'scale(1.2)' : undefined,
            }}
          />
        );
      })}
    </div>
  );
}

// ─── PhraseForm ───────────────────────────────────────────────────────────────

function PhraseForm({
  initial,
  listType,
  onSave,
  onCancel,
  saveLabel = 'Save',
}: {
  initial: FormState;
  listType: 'allow' | 'block';
  onSave: (form: FormState) => void;
  onCancel: () => void;
  saveLabel?: string;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const phraseRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    phraseRef.current?.focus();
  }, []);

  const colorObj = getCandyColor(form.color);
  const canSave = form.phrase.trim().length > 0 && form.name.trim().length > 0;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && canSave) { e.preventDefault(); onSave(form); }
    if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
  };

  const handleNameChange = (raw: string) => {
    const sanitised = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 24);
    setForm(f => ({ ...f, name: sanitised }));
  };

  return (
    <div className="rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-3 space-y-3">
      {/* Live preview */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-400 font-medium uppercase tracking-wide">Preview</span>
        <span
          className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-semibold border"
          style={{ background: colorObj.bg, borderColor: colorObj.border, color: colorObj.text }}
        >
          [{form.name || (listType === 'allow' ? 'ALLOW' : 'CUSTOM')}]
        </span>
      </div>

      {/* Phrase */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">
          {listType === 'allow' ? 'Phrase to protect' : 'Phrase to redact'}
          <span className="text-red-400 ml-0.5">*</span>
        </label>
        <input
          ref={phraseRef}
          type="text"
          value={form.phrase}
          onChange={e => setForm(f => ({ ...f, phrase: e.target.value }))}
          onKeyDown={handleKeyDown}
          placeholder={listType === 'allow' ? 'e.g. john@example.com' : 'e.g. Project Falcon'}
          className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Label + Match type row */}
      <div className="flex gap-2 items-start">
        <div className="flex-1 min-w-0">
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Redaction label<span className="text-red-400 ml-0.5">*</span>
          </label>
          <input
            type="text"
            value={form.name}
            onChange={e => handleNameChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={listType === 'allow' ? 'ALLOW' : 'CUSTOM'}
            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="flex-shrink-0">
          <label className="block text-xs font-medium text-gray-600 mb-1">Match type</label>
          <select
            value={form.matchType}
            onChange={e => setForm(f => ({ ...f, matchType: e.target.value as MatchType }))}
            className="px-2 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            {(Object.entries(MATCH_TYPE_LABELS) as [MatchType, string][]).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Color picker */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1.5">Label colour</label>
        <ColorPicker value={form.color} onChange={id => setForm(f => ({ ...f, color: id }))} />
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => canSave && onSave(form)}
          disabled={!canSave}
          className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed font-medium transition-colors"
        >
          {saveLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900 rounded-md hover:bg-gray-200 transition-colors"
        >
          Cancel
        </button>
        {!canSave && (
          <span className="text-xs text-gray-400">Phrase and label are required</span>
        )}
      </div>
    </div>
  );
}

// ─── PhraseCard ───────────────────────────────────────────────────────────────

function PhraseCard({
  phrase,
  savedFlash,
  onEdit,
  onDelete,
  onToggle,
}: {
  phrase: CustomPhraseRule;
  savedFlash: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
}) {
  const colorObj = getCandyColor(phrase.color);

  return (
    <div
      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border transition-all ${
        phrase.enabled ? 'border-gray-200 bg-white' : 'border-gray-100 bg-gray-50 opacity-55'
      }`}
    >
      {/* Colored label badge */}
      <span
        className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono font-semibold border flex-shrink-0 max-w-[120px] truncate"
        style={{ background: colorObj.bg, borderColor: colorObj.border, color: colorObj.text }}
        title={`[${phrase.name}]`}
      >
        [{phrase.name}]
      </span>

      {/* Phrase text */}
      <span className="flex-1 min-w-0 text-sm text-gray-700 truncate font-mono" title={phrase.phrase}>
        {phrase.phrase ? phrase.phrase : <span className="text-gray-400 italic not-italic font-sans">no phrase set</span>}
      </span>

      {/* Match type chip */}
      <span className="hidden sm:inline text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 flex-shrink-0 font-mono">
        {phrase.matchType}
      </span>

      {/* Saved flash */}
      {savedFlash && (
        <span className="text-xs text-green-600 font-semibold flex-shrink-0 animate-pulse">✓</span>
      )}

      {/* Enable toggle */}
      <button
        type="button"
        onClick={onToggle}
        title={phrase.enabled ? 'Disable this rule' : 'Enable this rule'}
        className={`relative flex-shrink-0 w-8 h-4 rounded-full transition-colors ${phrase.enabled ? 'bg-green-500' : 'bg-gray-300'}`}
      >
        <span
          className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow-sm transition-all ${
            phrase.enabled ? 'left-[18px]' : 'left-[2px]'
          }`}
        />
      </button>

      {/* Edit */}
      <button
        type="button"
        onClick={onEdit}
        title="Edit"
        className="flex-shrink-0 p-1 text-gray-400 hover:text-blue-600 rounded hover:bg-blue-50 transition-colors"
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
        </svg>
      </button>

      {/* Delete */}
      <button
        type="button"
        onClick={onDelete}
        title="Delete"
        className="flex-shrink-0 p-1 text-gray-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>
    </div>
  );
}

// ─── PhrasePanel ──────────────────────────────────────────────────────────────

function PhrasePanel({
  listType,
  phrases,
  onAdd,
  onUpdate,
  onDelete,
}: {
  listType: 'allow' | 'block';
  phrases: CustomPhraseRule[];
  onAdd: (form: FormState) => Promise<void>;
  onUpdate: (id: string, updates: Partial<CustomPhraseRule>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const isAllow = listType === 'allow';
  const defaultColor = isAllow ? 'green' : 'coral';

  const [search, setSearch] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savedFlashId, setSavedFlashId] = useState<string | null>(null);

  const flashSave = (id: string) => {
    setSavedFlashId(id);
    setTimeout(() => setSavedFlashId(null), 1600);
  };

  const handleAdd = async (form: FormState) => {
    await onAdd(form);
    setIsAdding(false);
    flashSave('__new__');
  };

  const handleEditSave = async (id: string, form: FormState) => {
    await onUpdate(id, {
      phrase: form.phrase.trim(),
      name: form.name.trim(),
      color: form.color,
      matchType: form.matchType,
    });
    setEditingId(null);
    flashSave(id);
  };

  const handleToggle = async (phrase: CustomPhraseRule) => {
    await onUpdate(phrase.id, { enabled: !phrase.enabled });
    flashSave(phrase.id);
  };

  const handleDelete = async (id: string) => {
    await onDelete(id);
  };

  const filtered = phrases.filter(p =>
    !search ||
    p.phrase.toLowerCase().includes(search.toLowerCase()) ||
    p.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className={`rounded-xl border overflow-hidden ${isAllow ? 'border-green-200' : 'border-red-200'}`}>
      {/* Header */}
      <div className={`flex items-center justify-between px-4 py-3 ${isAllow ? 'bg-green-50' : 'bg-red-50'}`}>
        <div>
          <h3 className={`text-sm font-semibold ${isAllow ? 'text-green-900' : 'text-red-900'}`}>
            {isAllow ? '✓ Allow List' : '✕ Block List'}
          </h3>
          <p className={`text-xs mt-0.5 ${isAllow ? 'text-green-700' : 'text-red-700'}`}>
            {isAllow ? 'Phrases that will never be redacted' : 'Phrases that will always be redacted'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {savedFlashId === '__new__' && (
            <span className="text-xs text-green-600 font-semibold">✓ Added</span>
          )}
          <span className="text-xs text-gray-500 font-medium tabular-nums">
            {phrases.length} {phrases.length === 1 ? 'rule' : 'rules'}
          </span>
          <button
            type="button"
            onClick={() => { setIsAdding(true); setEditingId(null); }}
            disabled={isAdding}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              isAllow ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'
            }`}
          >
            + Add
          </button>
        </div>
      </div>

      <div className="p-3 bg-white space-y-2">
        {/* Add form */}
        {isAdding && (
          <PhraseForm
            initial={{
              phrase: '',
              name: generateNextCustomName(phrases, listType),
              color: defaultColor,
              matchType: 'ci',
            }}
            listType={listType}
            onSave={handleAdd}
            onCancel={() => setIsAdding(false)}
            saveLabel="Add rule"
          />
        )}

        {/* Search bar — only shown when list has enough items to warrant it */}
        {phrases.length > 3 && (
          <input
            type="text"
            placeholder={`Search ${isAllow ? 'allow' : 'block'} list…`}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        )}

        {/* Empty state */}
        {filtered.length === 0 && !isAdding && (
          <div className="text-center py-7 text-gray-400">
            <div className={`text-3xl mb-1.5 ${isAllow ? 'text-green-300' : 'text-red-300'}`}>
              {isAllow ? '✓' : '✕'}
            </div>
            <p className="text-xs font-medium">
              {search ? 'No matches found' : `No ${isAllow ? 'allow' : 'block'} rules yet`}
            </p>
            {!search && (
              <p className="text-xs mt-0.5 text-gray-300">
                Click <strong className="font-semibold">+ Add</strong> to create one
              </p>
            )}
          </div>
        )}

        {/* Item list */}
        <div className="space-y-1.5">
          {filtered.map(phrase => (
            <div key={phrase.id}>
              {editingId === phrase.id ? (
                <PhraseForm
                  initial={{
                    phrase: phrase.phrase,
                    name: phrase.name,
                    color: phrase.color || defaultColor,
                    matchType: phrase.matchType,
                  }}
                  listType={listType}
                  onSave={form => handleEditSave(phrase.id, form)}
                  onCancel={() => setEditingId(null)}
                  saveLabel="Save changes"
                />
              ) : (
                <PhraseCard
                  phrase={phrase}
                  savedFlash={savedFlashId === phrase.id}
                  onEdit={() => { setEditingId(phrase.id); setIsAdding(false); }}
                  onDelete={() => handleDelete(phrase.id)}
                  onToggle={() => handleToggle(phrase)}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── CustomPhrases (main export) ─────────────────────────────────────────────

export const CustomPhrases: React.FC = () => {
  const storage = PrivacyStorageManager.getInstance();

  const [customPhrases, setCustomPhrases] = useState<CustomPhraseRule[]>(() =>
    storage.getCustomPhrases() || []
  );

  const reload = () => setCustomPhrases(storage.getCustomPhrases() || []);

  const handleAdd = useCallback(async (listType: 'allow' | 'block', form: FormState) => {
    await storage.addCustomPhrase({
      listType,
      phrase: form.phrase.trim(),
      name: form.name.trim(),
      color: form.color,
      matchType: form.matchType,
      enabled: true,
    });
    reload();
  }, []);

  const handleUpdate = useCallback(async (id: string, updates: Partial<CustomPhraseRule>) => {
    await storage.updateCustomPhrase(id, updates);
    reload();
  }, []);

  const handleDelete = useCallback(async (id: string) => {
    await storage.deleteCustomPhrase(id);
    reload();
  }, []);

  const allowPhrases = customPhrases.filter(p => p.listType === 'allow');
  const blockPhrases = customPhrases.filter(p => p.listType === 'block');

  return (
    <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
      <PhrasePanel
        listType="allow"
        phrases={allowPhrases}
        onAdd={form => handleAdd('allow', form)}
        onUpdate={handleUpdate}
        onDelete={handleDelete}
      />
      <PhrasePanel
        listType="block"
        phrases={blockPhrases}
        onAdd={form => handleAdd('block', form)}
        onUpdate={handleUpdate}
        onDelete={handleDelete}
      />
    </div>
  );
};
