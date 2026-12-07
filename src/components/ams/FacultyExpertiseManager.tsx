// refreshed at 1792075250902
"use client";

import React, { useState, useEffect, useRef } from "react";
import { Search, Filter, Download, Edit3, Lock, Eye, AlertCircle, X, Check, Globe, Upload, ChevronDown, ChevronUp } from "lucide-react";

export function FacultyExpertiseManager() {
  const [profiles, setProfiles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProfile, setSelectedProfile] = useState<any | null>(null);
  const [editWindows, setEditWindows] = useState<any[]>([]);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  
  // Duration Modal State
  const [showDurationModal, setShowDurationModal] = useState(false);
  const [grantType, setGrantType] = useState<"all" | "single" | "bulk">("all");
  const [targetFacultyId, setTargetFacultyId] = useState<string>("");
  
  const [durationValue, setDurationValue] = useState<number>(10);
  const [durationUnit, setDurationUnit] = useState<"minutes" | "hours">("minutes");
  const [useCustomExpiry, setUseCustomExpiry] = useState(false);
  const [customExpiry, setCustomExpiry] = useState<string>("");

  // Bulk State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [bulkEmails, setBulkEmails] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<any[]>([]);
  const [validIds, setValidIds] = useState<string[]>([]);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [validatingBulk, setValidatingBulk] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/ams/internal/faculty/expertise");
      if (res.ok) {
        const data = await res.json();
        setProfiles(data.profiles || []);
        setEditWindows(data.editWindows || []);
      }
    } catch (err) {
      console.error("Failed to fetch expertise data", err);
    } finally {
      setLoading(false);
    }
  };

  const submitGrant = async () => {
    try {
      const payload: any = {
        scope: grantType === "all" ? "all_faculty" : grantType === "single" ? "single_faculty" : "selected_faculty",
      };

      if (grantType === "single") payload.externalUserId = targetFacultyId;
      if (grantType === "bulk") payload.selectedFacultyIds = validIds;

      if (useCustomExpiry && customExpiry) {
        payload.customExpiry = new Date(customExpiry).toISOString();
      } else {
        if (durationUnit === "minutes") payload.durationMinutes = durationValue;
        if (durationUnit === "hours") payload.durationHours = durationValue;
      }

      const res = await fetch("/api/ams/internal/faculty/expertise/edit-windows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(result.error || "Unable to save the editing permission. Please retry.");
        return;
      }
      setShowDurationModal(false);
      setShowBulkModal(false);
      await fetchData();
    } catch (err) {
      console.error(err);
      alert("Unable to save the editing permission. Please retry.");
    }
  };

  const revokeEditing = async (externalUserId?: string) => {
    try {
      const scope = externalUserId ? "single_faculty" : "all_faculty";
      const payload = { scope, targetId: externalUserId };
      const res = await fetch("/api/ams/internal/faculty/expertise/edit-windows/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(result.error || "Unable to revoke the editing permission. Please retry.");
        return;
      }
      await fetchData();
    } catch (err) {
      console.error(err);
      alert("Unable to revoke the editing permission. Please retry.");
    }
  };

  const handleBulkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkFile(file);
    
    setBulkEmails([]);
    setValidatingBulk(true);
    setShowBulkModal(true);
    
    try {
      const formData = new FormData();
      formData.append("file", file);
      
      const res = await fetch("/api/ams/internal/faculty/expertise/bulk-validate", {
         method: "POST",
         body: formData
      });
      if (res.ok) {
         const data = await res.json();
         setBulkStatus(data.results || []);
         setValidIds(data.validIds || []);
         setBulkEmails(data.results ? data.results.map((r: any) => r.email) : []);
      } else {
         const data = await res.json().catch(() => ({}));
         setBulkStatus([{ email: file.name, status: data.error || "Validation Failed" }]);
         setValidIds([]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setValidatingBulk(false);
    }
  };;

  const exportCsv = async () => {
    const response = await fetch("/api/ams/internal/faculty/expertise/export", { cache: "no-store" });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      alert(result.error || "Unable to export faculty expertise. Please retry.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `faculty_expertise_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filtered = profiles.filter(p => {
    const term = searchTerm.toLowerCase();
    const fullName = (p.full_name || [p.first_name, p.last_name].filter(Boolean).map((s: string) => s.trim()).filter(Boolean).join(" ")).toLowerCase();
    return (fullName.includes(term) ||
            p.first_name?.toLowerCase().includes(term) || 
            p.last_name?.toLowerCase().includes(term) || 
            p.email?.toLowerCase().includes(term) ||
            p.department?.toLowerCase().includes(term));
  });

  const isEditingAllowed = (externalUserId: string) => {
    const now = new Date();
    return editWindows.some(w => {
      const expires = new Date(w.expires_at);
      if (w.revoked_at || expires < now) return false;
      if (w.scope === 'all_faculty') return true;
      if (w.scope === 'single_faculty' && w.faculty_id === externalUserId) return true;
      if (w.scope === 'selected_faculty' && w.members?.includes(externalUserId)) return true; // assuming member inclusion via API if supported
      return false;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Faculty Expertise Directory</h2>
          <p className="text-sm text-[#6b6b80] mt-1">Review faculty domains, skills, and manage profile edit permissions.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <input type="file" accept=".csv, .xlsx" className="hidden" ref={fileInputRef} onChange={handleBulkUpload} />
          <button onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#e4e4e8] rounded-xl text-sm font-semibold text-[#1a1a2e] hover:bg-[#f8f8f8] transition-colors shadow-sm">
            <Upload className="w-4 h-4" />
            Grant by File
          </button>
          <button onClick={() => revokeEditing()} className="inline-flex items-center gap-2 px-4 py-2 bg-red-50 border border-red-200 text-red-600 rounded-xl text-sm font-semibold hover:bg-red-100 transition-colors shadow-sm">
            <Lock className="w-4 h-4" />
            Revoke All
          </button>
          <button onClick={exportCsv} className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#e4e4e8] rounded-xl text-sm font-semibold text-[#1a1a2e] hover:bg-[#f8f8f8] transition-colors shadow-sm">
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button onClick={() => { setGrantType("all"); setShowDurationModal(true); }} className="inline-flex items-center gap-2 px-4 py-2 bg-[#1a1a2e] text-white rounded-xl text-sm font-semibold hover:bg-[#2a2a4a] transition-colors shadow-sm">
            <Edit3 className="w-4 h-4" />
            Allow/Extend Editing for All
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-[#e4e4e8] overflow-hidden">
        <div className="p-4 border-b border-[#e4e4e8] flex flex-wrap gap-4 items-center bg-[#fafafa]">
          <div className="relative flex-1 min-w-[250px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input 
              type="text" 
              placeholder="Search by name, email, or department..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white border border-[#e4e4e8] rounded-xl text-sm outline-none focus:border-[#10b981] transition-colors"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#f8f8f8] text-[#6b6b80] text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 sm:px-6 py-4 font-semibold">Faculty</th>
                <th className="px-6 py-4 font-semibold hidden md:table-cell">Department & Title</th>
                <th className="px-6 py-4 font-semibold hidden lg:table-cell">Domains & Skills</th>
                <th className="px-6 py-4 font-semibold hidden md:table-cell">Edit Permission</th>
                <th className="px-6 py-4 font-semibold text-right hidden md:table-cell">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e4e4e8]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-[#6b6b80]">
                    <div className="w-6 h-6 border-2 border-[#10b981] border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                    Loading directory...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-[#6b6b80]">No profiles found matching your search.</td>
                </tr>
              ) : (
                filtered.map(p => {
                  const editingAllowed = isEditingAllowed(p.external_user_id);
                  const rowKey = p.id || p.external_user_id || p.email;
                  const isExpanded = !!expandedRows[rowKey];

                  return (
                    <React.Fragment key={rowKey}>
                      <tr 
                        className="hover:bg-[#fafafa] transition-colors cursor-pointer md:cursor-default"
                        onClick={() => {
                          // Only toggle on mobile
                          if (typeof window !== 'undefined' && window.innerWidth < 768) {
                            setExpandedRows(prev => ({ ...prev, [rowKey]: !prev[rowKey] }));
                          }
                        }}
                      >
                        <td className="px-4 sm:px-6 py-4 w-full md:w-auto">
                          <div className="flex items-center justify-between gap-3 w-full">
                            <div className="flex-1 min-w-0 pr-1">
                              <div className="font-semibold text-[#1a1a2e] text-sm truncate" title={p.full_name || p.email}>
                                {p.full_name || [p.first_name, p.last_name].filter(Boolean).map((s: string) => s.trim()).filter(Boolean).join(" ") || p.email}
                              </div>
                              <div className="text-xs text-[#6b6b80] mt-0.5 truncate" title={p.email}>{p.email}</div>
                              
                              {/* Subtitle pill for phone view */}
                              <div className="md:hidden mt-1.5 flex flex-wrap items-center gap-1.5">
                                {(p.department || p.designation) && (
                                  <span className="text-[11px] text-[#475569] font-medium bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                    {[p.designation, p.department].filter(Boolean).filter(s => s !== '-').join(" • ") || 'Faculty'}
                                  </span>
                                )}
                                {editingAllowed ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#ecfdf5] text-[#059669] rounded text-[10px] font-bold border border-[#d1fae5]">
                                    <Edit3 className="w-2.5 h-2.5" />
                                    Editable
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#f1f5f9] text-[#64748b] rounded text-[10px] font-semibold border border-[#e2e8f0]">
                                    <Lock className="w-2.5 h-2.5" />
                                    Frozen
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Dropdown toggle arrow on phone view */}
                            <div className="md:hidden flex-shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedRows(prev => ({ ...prev, [rowKey]: !prev[rowKey] }));
                                }}
                                className={`p-1.5 rounded-full border transition-all ${
                                  isExpanded 
                                    ? "bg-[#10b981] text-white border-[#10b981] shadow-sm" 
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 border-slate-200"
                                }`}
                                title={isExpanded ? "Hide complete information" : "View complete information"}
                              >
                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="px-6 py-4 hidden md:table-cell">
                          <div className="font-medium text-[#1a1a2e]">{p.department || '-'}</div>
                          <div className="text-xs text-[#6b6b80] mt-0.5">{p.designation || '-'}</div>
                        </td>

                        <td className="px-6 py-4 max-w-[200px] hidden lg:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {(p.interested_domains || []).slice(0,2).map((d:string, i:number) => (
                              <span key={i} className="px-2 py-0.5 bg-[#f0f9ff] text-[#0284c7] rounded-md text-[10px] font-medium border border-[#e0f2fe] whitespace-nowrap">{d}</span>
                            ))}
                            {(p.skills || []).slice(0,2).map((s:string, i:number) => (
                              <span key={i} className="px-2 py-0.5 bg-[#f1f5f9] text-[#475569] rounded-md text-[10px] font-medium border border-[#e2e8f0] whitespace-nowrap">{s}</span>
                            ))}
                            {((p.interested_domains?.length || 0) + (p.skills?.length || 0)) > 4 && (
                              <span className="text-[10px] text-[#6b6b80] font-medium px-1">+more</span>
                            )}
                          </div>
                        </td>

                        <td className="px-6 py-4 hidden md:table-cell">
                          {editingAllowed ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#ecfdf5] text-[#059669] rounded-lg text-xs font-semibold border border-[#d1fae5]">
                              <Edit3 className="w-3 h-3" />
                              Editing Allowed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#f1f5f9] text-[#64748b] rounded-lg text-xs font-semibold border border-[#e2e8f0]">
                              <Lock className="w-3 h-3" />
                              Frozen
                            </span>
                          )}
                        </td>

                        <td className="px-6 py-4 text-right space-x-2 hidden md:table-cell">
                          <button onClick={() => { setGrantType("single"); setTargetFacultyId(p.external_user_id); setShowDurationModal(true); }} className="p-2 text-[#6b6b80] hover:text-[#10b981] hover:bg-[#e6f8f1] rounded-lg transition-colors" title={editingAllowed ? "Extend editing" : "Allow editing"}>
                              <Edit3 className="w-4 h-4" />
                          </button>
                          {editingAllowed && (
                            <button onClick={() => revokeEditing(p.external_user_id)} className="p-2 text-[#6b6b80] hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" title="Revoke editing">
                              <Lock className="w-4 h-4" />
                            </button>
                          )}
                          <button onClick={() => setSelectedProfile(p)} className="p-2 text-[#6b6b80] hover:text-[#1a1a2e] hover:bg-[#f1f5f9] rounded-lg transition-colors" title="View full profile">
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>

                      {/* Phone view expanded accordion card */}
                      {isExpanded && (
                        <tr className="md:hidden bg-[#f8fafc]/90 border-b border-[#e4e4e8] animate-in fade-in duration-150">
                          <td colSpan={5} className="px-4 py-4">
                            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm space-y-4">
                              {/* 1. Academic Position */}
                              <div>
                                <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Academic Position</h4>
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                    <span className="text-[10px] text-slate-400 block font-semibold uppercase">Department</span>
                                    <span className="font-bold text-slate-800">{p.department || '-'}</span>
                                  </div>
                                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                    <span className="text-[10px] text-slate-400 block font-semibold uppercase">Designation</span>
                                    <span className="font-bold text-slate-800">{p.designation || '-'}</span>
                                  </div>
                                  {p.qualification && (
                                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                      <span className="text-[10px] text-slate-400 block font-semibold uppercase">Qualification</span>
                                      <span className="font-medium text-slate-800">{p.qualification}</span>
                                    </div>
                                  )}
                                  {p.experience && (
                                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                      <span className="text-[10px] text-slate-400 block font-semibold uppercase">Experience</span>
                                      <span className="font-medium text-slate-800">{p.experience}</span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* 2. Interested Domains */}
                              <div>
                                <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Interested Domains</h4>
                                <div className="flex flex-wrap gap-1.5">
                                  {(p.interested_domains || []).length > 0 ? (
                                    p.interested_domains.map((d: string, i: number) => (
                                      <span key={i} className="px-2.5 py-1 bg-[#f0f9ff] text-[#0284c7] rounded-lg text-xs font-semibold border border-[#e0f2fe]">
                                        {d}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-xs text-slate-400 italic">No domains specified</span>
                                  )}
                                </div>
                              </div>

                              {/* 3. Technical Skills */}
                              <div>
                                <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Skills & Expertise</h4>
                                <div className="flex flex-wrap gap-1.5">
                                  {(p.skills || []).length > 0 ? (
                                    p.skills.map((s: string, i: number) => (
                                      <span key={i} className="px-2.5 py-1 bg-[#f1f5f9] text-[#475569] rounded-lg text-xs font-semibold border border-[#e2e8f0]">
                                        {s}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-xs text-slate-400 italic">No skills specified</span>
                                  )}
                                </div>
                              </div>

                              {/* 4. Areas of Expertise / Research Interests (if available) */}
                              {((p.areas_of_expertise && p.areas_of_expertise.length > 0) || (p.research_interests && p.research_interests.length > 0)) && (
                                <div>
                                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Research & Specialization</h4>
                                  <div className="flex flex-wrap gap-1.5">
                                    {(p.areas_of_expertise || []).map((a: string, i: number) => (
                                      <span key={i} className="px-2 py-0.5 bg-purple-50 text-purple-700 rounded-md text-xs font-medium border border-purple-200">
                                        {a}
                                      </span>
                                    ))}
                                    {(p.research_interests || []).map((r: string, i: number) => (
                                      <span key={i} className="px-2 py-0.5 bg-amber-50 text-amber-700 rounded-md text-xs font-medium border border-amber-200">
                                        {r}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* 5. Permission & Actions */}
                              <div className="pt-3 border-t border-slate-100 flex flex-col gap-2.5">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-semibold text-slate-500 uppercase">Edit Permission</span>
                                  {editingAllowed ? (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#ecfdf5] text-[#059669] rounded-lg text-xs font-semibold border border-[#d1fae5]">
                                      <Edit3 className="w-3 h-3" />
                                      Editing Allowed
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#f1f5f9] text-[#64748b] rounded-lg text-xs font-semibold border border-[#e2e8f0]">
                                      <Lock className="w-3 h-3" />
                                      Profile Frozen
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setGrantType("single");
                                      setTargetFacultyId(p.external_user_id);
                                      setShowDurationModal(true);
                                    }}
                                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition-colors shadow-sm"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    {editingAllowed ? "Extend Edit" : "Allow Edit"}
                                  </button>
                                  {editingAllowed && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        revokeEditing(p.external_user_id);
                                      }}
                                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-xl text-xs font-bold transition-colors shadow-sm"
                                      title="Revoke editing permission"
                                    >
                                      <Lock className="w-3.5 h-3.5" />
                                      Revoke
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedProfile(p);
                                    }}
                                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#1a1a2e] hover:bg-[#2a2a4a] text-white rounded-xl text-xs font-bold transition-colors shadow-sm"
                                    title="View full profile"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    Full Profile
                                  </button>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showBulkModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
             <div className="px-6 py-5 border-b border-[#e4e4e8] flex justify-between items-start bg-[#fafafa]">
              <h3 className="text-xl font-bold text-[#1a1a2e]">Bulk Validation Results</h3>
              <button onClick={() => setShowBulkModal(false)} className="p-2 text-[#6b6b80] hover:bg-[#e4e4e8] rounded-xl"><X className="w-5 h-5"/></button>
             </div>
             <div className="p-6 overflow-y-auto max-h-[60vh]">
               {validatingBulk ? (
                 <div className="text-center py-8">Validating {bulkEmails.length} emails...</div>
               ) : (
                 <div className="space-y-4">
                   <div className="text-sm font-semibold">Valid Verified Faculty: {validIds.length} / {bulkEmails.length}</div>
                   <table className="w-full text-xs text-left">
                     <thead><tr className="border-b"><th>Email</th><th>Status</th></tr></thead>
                     <tbody>
                       {bulkStatus.map((s, i) => (
                         <tr key={i} className="border-b border-[#e4e4e8]">
                           <td className="py-2">{s.email}</td>
                           <td className={`py-2 ${['Valid', 'Granted'].includes(s.status) ? 'text-emerald-600' : 'text-red-500'}`}>{s.status}</td>
                         </tr>
                       ))}
                     </tbody>
                   </table>
                 </div>
               )}
             </div>
             <div className="p-6 border-t bg-[#fafafa] flex justify-end gap-3">
               <button onClick={() => setShowBulkModal(false)} className="px-4 py-2 border rounded-xl">Cancel</button>
               {validIds.length > 0 && (
                 <button onClick={() => { setShowBulkModal(false); setGrantType("bulk"); setShowDurationModal(true); }} className="px-4 py-2 bg-primary text-white rounded-xl">Proceed to Set Duration</button>
               )}
             </div>
          </div>
        </div>
      )}

      {showDurationModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-[70]">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-6">
            <h3 className="text-xl font-bold mb-2">Grant Editing Permission</h3>
            <p className="text-sm text-muted-foreground mb-6">
              {grantType === "all" ? "This will allow all verified faculty in your institution to edit their expertise profile." 
                : grantType === "single" ? "This will allow the selected faculty to edit their profile." 
                : `This will allow ${validIds.length} faculty to edit their profile.`}
            </p>
            
            <div className="space-y-4">
              <label className="flex items-center gap-2 cursor-pointer">
                 <input type="radio" checked={!useCustomExpiry} onChange={() => setUseCustomExpiry(false)} />
                 <span className="text-sm font-medium">Fixed Duration</span>
              </label>
              {!useCustomExpiry && (
                <div className="flex gap-2 items-center pl-6">
                  <input type="number" min="1" value={durationValue} onChange={(e) => setDurationValue(parseInt(e.target.value)||1)} className="w-20 p-2 border rounded-lg" />
                  <select value={durationUnit} onChange={(e: any) => setDurationUnit(e.target.value)} className="p-2 border rounded-lg">
                    <option value="minutes">Minutes</option>
                    <option value="hours">Hours</option>
                  </select>
                </div>
              )}

              <label className="flex items-center gap-2 cursor-pointer mt-4">
                 <input type="radio" checked={useCustomExpiry} onChange={() => setUseCustomExpiry(true)} />
                 <span className="text-sm font-medium">Custom Expiry</span>
              </label>
              {useCustomExpiry && (
                <div className="pl-6">
                  <input type="datetime-local" value={customExpiry} onChange={(e) => setCustomExpiry(e.target.value)} className="p-2 border rounded-lg w-full" />
                </div>
              )}
            </div>

            <div className="mt-8 flex justify-end gap-3">
              <button onClick={() => setShowDurationModal(false)} className="px-4 py-2 border rounded-xl">Cancel</button>
              <button onClick={submitGrant} className="px-4 py-2 bg-emerald-600 text-white rounded-xl font-semibold">Grant Permission</button>
            </div>
          </div>
        </div>
      )}

      {selectedProfile && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-5 border-b border-[#e4e4e8] flex justify-between items-start bg-[#fafafa]">
              <div>
                <h3 className="text-xl font-bold text-[#1a1a2e] tracking-tight">{selectedProfile.full_name || [selectedProfile.first_name, selectedProfile.last_name].filter(Boolean).map((s: string) => s.trim()).filter(Boolean).join(" ") || selectedProfile.email}</h3>
                <div className="text-sm font-medium text-[#6b6b80] mt-1 flex items-center gap-2">
                  {selectedProfile.designation && selectedProfile.designation !== '-' && (
                    <span>{selectedProfile.designation}</span>
                  )}
                  {selectedProfile.designation && selectedProfile.designation !== '-' && selectedProfile.department && selectedProfile.department !== '-' && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#9ca3af] inline-block" />
                  )}
                  {selectedProfile.department && selectedProfile.department !== '-' && (
                    <span>{selectedProfile.department}</span>
                  )}
                  {(!selectedProfile.designation || selectedProfile.designation === '-') && (!selectedProfile.department || selectedProfile.department === '-') && (
                    <span>Faculty Member</span>
                  )}
                </div>
              </div>
              <button onClick={() => setSelectedProfile(null)} className="p-2 text-[#6b6b80] hover:bg-[#e4e4e8] rounded-xl transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto custom-scrollbar flex-1 space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div>
                    <h4 className="text-xs font-bold text-[#a1a1aa] uppercase tracking-wider mb-3">Contact & Identity</h4>
                    <div className="space-y-3 bg-[#f8f8f8] p-4 rounded-xl border border-[#e4e4e8]">
                      <div>
                        <div className="text-[10px] font-semibold text-[#a1a1aa] uppercase tracking-wider mb-0.5">Email</div>
                        <div className="text-sm font-medium text-[#1a1a2e]">{selectedProfile.email}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold text-[#a1a1aa] uppercase tracking-wider mb-0.5">Experience</div>
                        <div className="text-sm font-medium text-[#1a1a2e]">{selectedProfile.experience || 'Not specified'}</div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-[#a1a1aa] uppercase tracking-wider mb-3">Professional Links</h4>
                    <div className="space-y-2">
                      {selectedProfile.linkedin ? (
                        <a href={selectedProfile.linkedin} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm font-medium text-[#0077b5] hover:underline">
                          <Globe className="w-4 h-4" /> LinkedIn Profile
                        </a>
                      ) : <span className="text-sm text-[#a1a1aa]">No LinkedIn provided</span>}
                      {selectedProfile.personal_website ? (
                        <a href={selectedProfile.personal_website} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm font-medium text-[#1a1a2e] hover:underline">
                          <Globe className="w-4 h-4" /> Personal Website / GitHub
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <div>
                    <h4 className="text-xs font-bold text-[#a1a1aa] uppercase tracking-wider mb-3">Expertise & Skills</h4>
                    <div className="space-y-4">
                      <div>
                        <div className="text-xs font-semibold text-[#1a1a2e] mb-2">Interested Domains</div>
                        <div className="flex flex-wrap gap-1.5">
                          {(selectedProfile.interested_domains || []).map((d:string, i:number) => (
                            <span key={i} className="px-2.5 py-1 bg-[#f0f9ff] text-[#0284c7] rounded-lg text-xs font-semibold border border-[#e0f2fe]">{d}</span>
                          ))}
                          {!(selectedProfile.interested_domains?.length) && <span className="text-xs text-[#a1a1aa]">None specified</span>}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-[#1a1a2e] mb-2">Technical Skills</div>
                        <div className="flex flex-wrap gap-1.5">
                          {(selectedProfile.skills || []).map((s:string, i:number) => (
                            <span key={i} className="px-2.5 py-1 bg-[#f1f5f9] text-[#475569] rounded-lg text-xs font-semibold border border-[#e2e8f0]">{s}</span>
                          ))}
                          {!(selectedProfile.skills?.length) && <span className="text-xs text-[#a1a1aa]">None specified</span>}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-[#1a1a2e] mb-2">Open To</div>
                        <div className="flex flex-wrap gap-1.5">
                          {(selectedProfile.open_to || []).map((o:string, i:number) => (
                            <span key={i} className="px-2.5 py-1 bg-[#fdf4ff] text-[#c026d3] rounded-lg text-xs font-semibold border border-[#fae8ff]">{o}</span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-[#a1a1aa] uppercase tracking-wider mb-3">Short Bio</h4>
                <div className="bg-[#f8f8f8] p-4 rounded-xl border border-[#e4e4e8] text-sm text-[#475569] leading-relaxed whitespace-pre-wrap">
                  {selectedProfile.bio || 'No bio provided.'}
                </div>
              </div>
              
              <div>
                <h4 className="text-xs font-bold text-[#a1a1aa] uppercase tracking-wider mb-3">Admin Notes (AMS Only)</h4>
                <div className="bg-[#f8f8f8] p-4 rounded-xl border border-[#e4e4e8] text-sm text-[#475569] leading-relaxed whitespace-pre-wrap">
                  {selectedProfile.admin_notes || 'No admin notes provided.'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}




