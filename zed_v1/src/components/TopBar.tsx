import React from 'react';

export const TopBar: React.FC = () => {
  return (
    <div className="h-16 bg-white/70 backdrop-blur-sm border-b border-gray-200 flex items-center justify-between px-6">
      <div className="flex items-center space-x-4">
        <h1 className="text-xl font-semibold text-slate-600">Zed</h1>
        <div className="text-sm text-slate-500">v1 MVP</div>
      </div>
      
      <div className="flex items-center space-x-4">
        {/* Model Selector Placeholder */}
        <div className="flex items-center space-x-2">
          <label className="text-sm text-slate-500">Model:</label>
          <select className="px-3 py-1 text-sm bg-white border border-gray-300 rounded-md text-slate-600">
            <option>Select Model</option>
            <option>OpenAI GPT-3.5</option>
            <option>Anthropic Claude</option>
            <option>Google Gemini</option>
          </select>
        </div>
        
        {/* Privacy Toggle Placeholder */}
        <div className="flex items-center space-x-2">
          <label className="text-sm text-slate-500">Privacy:</label>
          <button className="px-3 py-1 text-sm bg-slate-100 border border-gray-300 rounded-md text-slate-500">
            Off
          </button>
        </div>
        
        {/* Settings Button */}
        <button className="p-2 text-slate-500 hover:text-slate-600 hover:bg-slate-100 rounded-md transition-colors">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </button>
      </div>
    </div>
  );
};
