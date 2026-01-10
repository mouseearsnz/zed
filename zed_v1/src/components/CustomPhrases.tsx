import React, { useState } from 'react';
import { PrivacyStorageManager } from '../privacy/storage';
import { CustomPhraseRule, generateNextCustomName, MatchType } from '../privacy/types';

export const CustomPhrases: React.FC = () => {
  const storage = PrivacyStorageManager.getInstance();
  const [customPhrases, setCustomPhrases] = useState<CustomPhraseRule[]>(() => {
    const phrases = storage.getCustomPhrases();
    return phrases || [];
  });
  const [activeTab, setActiveTab] = useState<'allow' | 'block'>('allow');
  const [searchTerm, setSearchTerm] = useState('');

  const addCustomPhrase = (listType: 'allow' | 'block') => {
    const newRule: Omit<CustomPhraseRule, 'id' | 'createdAt' | 'updatedAt'> = {
      listType,
      name: generateNextCustomName(customPhrases.filter(p => p.listType === 'block'), 'block'),
      phrase: '',
      matchType: 'ci' as MatchType,
      enabled: true
    };
    
    console.log('[CUSTOM_PHRASES_DEBUG] Adding phrase:', { listType, newRule });
    
    setCustomPhrases(prev => {
      const updated = [...prev, { ...newRule, id: crypto.randomUUID(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
      storage.addCustomPhrase(newRule);
      return updated;
    });
  };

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

  const filteredPhrases = customPhrases.filter(phrase => 
    phrase.listType === activeTab && 
    (phrase.name.toLowerCase().includes(searchTerm.toLowerCase()) || searchTerm === '')
  );

  return (
    <div className="p-6 bg-white rounded-lg shadow-md">
      <div className="p-4 border-b border-gray-200">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-medium text-gray-900">Custom Phrases</h3>
        </div>
        
        {/* Tab Controls */}
        <div className="flex space-x-1 mb-4">
          <button
            onClick={() => setActiveTab('allow')}
            className={`px-4 py-2 text-sm font-medium rounded-l ${
              activeTab === 'allow' 
                ? 'bg-blue-500 text-white' 
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
          >
            Don't Redact (Allowlist)
          </button>
          <button
            onClick={() => setActiveTab('block')}
            className={`px-4 py-2 text-sm font-medium rounded-l ${
              activeTab === 'block' 
                ? 'bg-red-500 text-white' 
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
          >
            Always Redact (Blocklist)
          </button>
        </div>

        {/* Search */}
        <div className="mb-4">
          <input
            type="text"
            placeholder="Search phrases..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Add Button */}
        <div className="mb-4">
          <button
            onClick={() => addCustomPhrase(activeTab)}
            className="w-full px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 font-medium"
          >
            + Add {activeTab === 'allow' ? 'Allowlist' : 'Blocklist'} Item
          </button>
        </div>

        {/* Phrases List */}
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {filteredPhrases.map((phrase, index) => (
            <div key={phrase.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-md">
              <div className="flex-1">
                <input
                  type="text"
                  value={phrase.name}
                  onChange={(e) => {
                    console.log('[CUSTOM_PHRASES_DEBUG] Name input change:', phrase.id, e.target.value);
                    updateCustomPhrase(phrase.id, { name: e.target.value });
                  }}
                  className="w-full px-2 py-1 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Name"
                />
                <input
                  type="text"
                  value={phrase.phrase}
                  onChange={(e) => {
                    console.log('[CUSTOM_PHRASES_DEBUG] Phrase input change:', phrase.id, e.target.value);
                    updateCustomPhrase(phrase.id, { phrase: e.target.value });
                  }}
                  className="w-full px-2 py-1 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Phrase"
                />
                <select
                  value={phrase.matchType}
                  onChange={(e) => {
                    const matchType = e.target.value as MatchType;
                    let phraseValue = phrase.phrase;
                    if (matchType === 'exact') {
                      phraseValue = '\\b' + phrase.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b';
                    }
                    updateCustomPhrase(phrase.id, { matchType, phrase: phraseValue });
                  }}
                  className="w-full px-2 py-1 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="ci">Case-insensitive</option>
                  <option value="exact">Exact</option>
                  <option value="whole_word">Whole word</option>
                  <option value="regex">Regex</option>
                </select>
              </div>
              <div className="flex items-center space-x-2">
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={phrase.enabled}
                    onChange={(e) => updateCustomPhrase(phrase.id, { enabled: e.target.checked })}
                    className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                  />
                  <span className="ml-2 text-sm text-gray-700">Enabled</span>
                </label>
                <button
                  onClick={() => deleteCustomPhrase(phrase.id)}
                  className="p-2 text-red-600 hover:text-red-800 font-medium"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
