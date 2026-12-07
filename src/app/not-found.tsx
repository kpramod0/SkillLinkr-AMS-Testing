import React from 'react';
import Link from 'next/link';
import { AlertCircle } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#0f172a] flex items-center justify-center p-4">
      <div className="bg-[#ffffff] border border-[#e2e8f0] rounded-2xl p-8 max-w-md w-full text-center shadow-sm">
        <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4 border border-amber-200">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-[#0f172a] mb-2">Tenant Workspace Not Found</h1>
        <p className="text-sm text-[#64748b] leading-relaxed mb-6">
          The requested university workspace address does not exist or is not registered on SkillLinkr.
        </p>
        <a
          href="http://localhost:3000/main/academic"
          className="inline-block px-5 py-2.5 bg-[#d97706] hover:bg-[#b45309] text-white font-medium text-sm rounded-xl transition-colors shadow-sm"
        >
          Return to SkillLinkr
        </a>
      </div>
    </div>
  );
}
