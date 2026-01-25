import React, { useState, useCallback } from 'react';
import { PrivacyStorageManager } from '../privacy/storage';
import { CustomPhraseRule, generateNextCustomName, MatchType } from '../privacy/types';

export const CustomPhrases: React.FC = () => {
  const storage = PrivacyStorageManager.getInstance();
  const [customPhrases, setCustomPhrases] = useState<CustomPhraseRule[]>(() => {
    const phrases = storage.getCustomPhrases();
    return phrases || [];
  });
  const [allowSearchTerm, setAllowSearchTerm] = useState('');
  const [blockSearchTerm, setBlockSearchTerm] = useState('');

  const addCustomPhrase = useCallback((listType: 'allow' | 'block') => {
    setCustomPhrases(prev => {
      const existingForType = prev.filter(p => p.listType === listType);
      const generatedName = generateNextCustomName(existingForType, listType);
      console.log('[CUSTOM_PHRASES_DEBUG] Generating name for', listType, 'existing:', existingForType.map(p => p.name), 'generated:', generatedName);
      
      const newRule: Omit<CustomPhraseRule, 'id' | 'createdAt' | 'updatedAt'> = {
        listType,
        name: generatedName,
        phrase: '',
        matchType: 'ci' as MatchType,
        enabled: true
      };
      
      console.log('[CUSTOM_PHRASES_DEBUG] Adding phrase:', { listType, newRule });
      
      const updated = [...prev, { ...newRule, id: crypto.randomUUID(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
      storage.addCustomPhrase(newRule);
      return updated;
    });
  }, []);

  const updateCustomPhrase = (id: string, updates: Partial<CustomPhraseRule>) => {
    console.log('[CUSTOM_PHRASES_DEBUG] Updating phrase:', id, updates);
    setCustomPhrases(prev => {
      const updated = prev.map(phrase => 
        phrase.id === id ? { ...phrase, ...updates } : phrase
      );
      storage.updateCustomPhrase(id, updates);
      return updated;
    });
  };

  const deleteCustomPhrase = (id: string) => {
    setCustomPhrases(prev => {
      const updated = prev.filter(phrase => phrase.id !== id);
      storage.deleteCustomPhrase(id);
      return updated;
    });
  };

  const allowPhrases = customPhrases.filter(p => p.listType === 'allow');
  const blockPhrases = customPhrases.filter(p => p.listType === 'block');

  const filteredAllowPhrases = allowPhrases.filter(phrase => 
    phrase.phrase.toLowerCase().includes(allowSearchTerm.toLowerCase()) || allowSearchTerm === ''
  );

  const filteredBlockPhrases = blockPhrases.filter(phrase => 
    phrase.phrase.toLowerCase().includes(blockSearchTerm.toLowerCase()) || blockSearchTerm === ''
  );

  return (
    <div className="p-6 bg-white rounded-lg shadow-md">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Allowlist Panel */}
        <div className="border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-medium text-gray-900">Allow List</h3>
            <p className="text-sm text-gray-600">These phrases will never be redacted</p>
          </div>

          <button
            onClick={() => addCustomPhrase('allow')}
            className="w-full mb-4 px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500"
          >
            + Add Allow Item
          </button>

          <div className="mb-4">
            <input
              type="text"
              placeholder="Search allowlist..."
              value={allowSearchTerm}
              onChange={(e) => setAllowSearchTerm(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto">
            {filteredAllowPhrases.map((phrase, index) => (
              <div key={phrase.id} className="flex flex-col gap-2 p-2 border border-gray-100 rounded-md">
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={phrase.phrase}
                    onChange={(e) => {
                      console.log('[CUSTOM_PHRASES_DEBUG] Phrase input change:', phrase.id, e.target.value);
                      updateCustomPhrase(phrase.id, { phrase: e.target.value });
                    }}
                    className="flex-1 min-w-0 px-2 py-1 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Phrase"
                  />
                  <div className="px-2 py-1 bg-gray-100 rounded text-xs font-mono text-gray-600 whitespace-nowrap">
                    ALLOW_{index + 1}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={phrase.name}
                    onChange={(e) => {
                      console.log('[CUSTOM_PHRASES_DEBUG] Name input change:', phrase.id, e.target.value);
                      updateCustomPhrase(phrase.id, { name: e.target.value });
                    }}
                    className="w-24 px-2 py-1 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Name"
                  />
                  <button
                    onClick={() => updateCustomPhrase(phrase.id, { enabled: !phrase.enabled })}
                    className={`px-3 py-1 rounded text-sm font-medium ${
                      phrase.enabled 
                        ? 'bg-green-100 text-green-800 hover:bg-green-200' 
                        : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                    }`}
                  >
                    {phrase.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    onClick={() => deleteCustomPhrase(phrase.id)}
                    className="px-3 py-1 bg-red-600 text-white rounded text-sm font-medium hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Blocklist Panel */}
        <div className="border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-medium text-gray-900">Block List</h3>
            <p className="text-sm text-gray-600">These phrases will always be redacted</p>
          </div>

          <button
            onClick={() => addCustomPhrase('block')}
            className="w-full mb-4 px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500"
          >
            + Add Block Item
          </button>

          <div className="mb-4">
            <input
              type="text"
              placeholder="Search blocklist..."
              value={blockSearchTerm}
              onChange={(e) => setBlockSearchTerm(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto">
            {filteredBlockPhrases.map((phrase, index) => (
              <div key={phrase.id} className="flex flex-col gap-2 p-2 border border-gray-100 rounded-md">
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={phrase.phrase}
                    onChange={(e) => {
                      console.log('[CUSTOM_PHRASES_DEBUG] Phrase input change:', phrase.id, e.target.value);
                      updateCustomPhrase(phrase.id, { phrase: e.target.value });
                    }}
                    className="flex-1 min-w-0 px-2 py-1 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Phrase"
                  />
                  <div className="px-2 py-1 bg-gray-100 rounded text-xs font-mono text-gray-600 whitespace-nowrap">
                    CUSTOM_{index + 1}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={phrase.name}
                    onChange={(e) => {
                      console.log('[CUSTOM_PHRASES_DEBUG] Name input change:', phrase.id, e.target.value);
                      updateCustomPhrase(phrase.id, { name: e.target.value });
                    }}
                    className="w-24 px-2 py-1 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Name"
                  />
                  <button
                    onClick={() => updateCustomPhrase(phrase.id, { enabled: !phrase.enabled })}
                    className={`px-3 py-1 rounded text-sm font-medium ${
                      phrase.enabled 
                        ? 'bg-green-100 text-green-800 hover:bg-green-200' 
                        : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                    }`}
                  >
                    {phrase.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    onClick={() => deleteCustomPhrase(phrase.id)}
                    className="px-3 py-1 bg-red-600 text-white rounded text-sm font-medium hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
