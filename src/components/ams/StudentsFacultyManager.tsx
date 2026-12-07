"use client";
import React, { useState, useEffect } from "react";
import { 
  Download, Upload, CheckCircle2, AlertCircle, FileSpreadsheet, 
  Loader2, Eye, UserPlus, Edit2, Trash2, Globe, UserCheck, 
  UserX, ShieldAlert, X, Save, Plus, ChevronDown, ChevronUp
} from "lucide-react";

export function StudentsFacultyManager({ cycles }: { cycles: any[] }) {
  console.log("StudentsFacultyManager rendered with", cycles?.length, "cycles");
  const [activeTab, setActiveTab] = useState<"student" | "faculty">("student");
  const [inputMode, setInputMode] = useState<"manual" | "bulk">("manual");
  const [selectedCycle, setSelectedCycle] = useState<string>("");
  
  // Bulk import states
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  
  // Manual add states
  const [manualEmail, setManualEmail] = useState("");
  const [manualStatus, setManualStatus] = useState("active");
  const [manualAudience, setManualAudience] = useState("ALL_ELIGIBLE");
  const [manualDomains, setManualDomains] = useState("*");

  // Roster lists
  const [students, setStudents] = useState<any[]>([]);
  const [faculty, setFaculty] = useState<any[]>([]);
  
  // Edit modal state
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [editStatus, setEditStatus] = useState("");
  const [editAudience, setEditAudience] = useState("");
  const [editDomains, setEditDomains] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // General loading & message states
  const [loading, setLoading] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [submittingManual, setSubmittingManual] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{text: string, type: "success" | "error"} | null>(null);

  // Filter for active cycles (or fall back to all)
  const activeCycles = (cycles || []).filter(
    (c) => c.status === "active" || c.status === "open"
  );
  
  // Auto-select cycle on load
  useEffect(() => {
    if (activeCycles.length > 0) {
      if (!selectedCycle || !activeCycles.some(c => c.id === selectedCycle)) {
        setSelectedCycle(activeCycles[0].id);
      }
    } else if (cycles && cycles.length > 0 && !selectedCycle) {
      setSelectedCycle(cycles[0].id);
    }
  }, [cycles]);

  useEffect(() => {
    setStudents([]);
    setFaculty([]);
    setFile(null);
    setPreview(null);
    setExpandedRows({});
    setMessage(null);
    if (selectedCycle) fetchLists(selectedCycle, activeTab);
  }, [selectedCycle, activeTab]);

  const fetchLists = async (cycleId = selectedCycle, currentTab = activeTab, showLoading = true) => {
    if (!cycleId) return;
    if (showLoading) setLoadingList(true);
    try {
      const endpoint = `/api/ams/eligibility/${currentTab === 'faculty' ? 'faculty' : 'students'}?cycle_id=${cycleId}`;
      const res = await fetch(endpoint, { 
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' }
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to fetch roster");
      }
      const data = await res.json();
      if (currentTab === "student") setStudents(data || []);
      else setFaculty(data || []);
      return data;
    } catch (e: any) {
      console.error("fetchLists error:", e);
    } finally {
      if (showLoading) setLoadingList(false);
    }
  };

  // Main writes profile changes to the shared store; refresh focused and open tabs.
  useEffect(() => {
    if (!selectedCycle) return;
    const refresh = () => fetchLists(selectedCycle, activeTab, false);
    const intervalId = window.setInterval(refresh, 1500);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refresh);
    };
  }, [selectedCycle, activeTab]);

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualEmail.trim()) {
      setMessage({ text: "Please enter a user email address.", type: "error" });
      return;
    }
    if (!selectedCycle) {
      setMessage({ text: "Please select an Academic Cycle first.", type: "error" });
      return;
    }

    setSubmittingManual(true);
    setMessage(null);

    try {
      const isFaculty = activeTab === "faculty";
      const endpoint = `/api/ams/eligibility/${isFaculty ? 'faculty' : 'students'}`;
      
      const payload = isFaculty ? {
        cycle_id: selectedCycle,
        email: manualEmail.trim(),
        audience_type: manualAudience,
        allowed_domains: manualDomains,
        is_all_domains: manualDomains.trim() === "*"
      } : {
        cycle_id: selectedCycle,
        email: manualEmail.trim(),
        status: manualStatus,
        allowed_domains: manualDomains,
        is_all_domains: manualDomains.trim() === "*"
      };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Failed to add ${activeTab}`);
      }

      setMessage({ 
        text: `Successfully added ${activeTab === "student" ? "Student" : "Faculty"} '${manualEmail.trim()}' to cycle roster!`, 
        type: "success" 
      });
      setManualEmail("");
      setManualDomains("*");
      
      // Instantly refresh list
      await fetchLists(selectedCycle, activeTab);
    } catch (e: any) {
      setMessage({ text: e.message || `Failed to add ${activeTab}`, type: "error" });
    } finally {
      setSubmittingManual(false);
    }
  };

  const handleDelete = async (id: string, email: string) => {
    if (!confirm(`Are you sure you want to remove '${email}' from this cycle roster?`)) return;
    setDeletingId(id);
    setMessage(null);

    try {
      const endpoint = `/api/ams/eligibility/${activeTab === 'faculty' ? 'faculty' : 'students'}?id=${id}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete record");

      setMessage({ text: `Removed '${email}' from cycle roster.`, type: "success" });
      await fetchLists(selectedCycle, activeTab);
    } catch (e: any) {
      setMessage({ text: e.message || "Failed to delete record", type: "error" });
    } finally {
      setDeletingId(null);
    }
  };

  const handleFacultyLifecycle = async (facultyId: string, email: string, action: string) => {
    let reason = "Admin action";
    if (action === "disable_access" || action === "revoke_verification") {
      const input = window.prompt(`Please provide a reason for this action on ${email}:`);
      if (input === null) return;
      reason = input || "Admin action";
    }
    
    if (!confirm(`Are you sure you want to perform '${action}' on '${email}'?`)) return;

    try {
      const endpoint = "/api/ams/internal/faculty/manage";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ faculty_id: facultyId, action, reason })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update faculty lifecycle");

      setMessage({ text: `Faculty lifecycle updated successfully for ${email}.`, type: "success" });
      await fetchLists(selectedCycle, activeTab);
    } catch (e: any) {
      setMessage({ text: e.message || "Failed to update faculty lifecycle", type: "error" });
    }
  };

  const openEditModal = (item: any) => {
    setEditingItem(item);
    setEditStatus(item.status || "active");
    setEditAudience(item.audience_type || "ALL_ELIGIBLE");
    setEditDomains(item.is_all_domains ? "*" : (item.allowed_domains || []).join(", "));
  };

  const handleSaveEdit = async () => {
    if (!editingItem) return;
    setSavingEdit(true);
    setMessage(null);

    try {
      const isFaculty = activeTab === "faculty";
      const endpoint = `/api/ams/eligibility/${isFaculty ? 'faculty' : 'students'}`;
      
      const payload = isFaculty ? {
        id: editingItem.id,
        audience_type: editAudience,
        allowed_domains: editDomains,
        is_all_domains: editDomains.trim() === "*"
      } : {
        id: editingItem.id,
        status: editStatus,
        allowed_domains: editDomains,
        is_all_domains: editDomains.trim() === "*"
      };

      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update record");

      setMessage({ text: `Updated roster record for '${editingItem.email}'.`, type: "success" });
      setEditingItem(null);
      await fetchLists(selectedCycle, activeTab);
    } catch (e: any) {
      setMessage({ text: e.message || "Failed to update record", type: "error" });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setFile(e.target.files[0]);
      setPreview(null);
      setMessage(null);
    }
  };

  const downloadTemplate = () => {
    const isFaculty = activeTab === "faculty";
    const header = "email,eligibility,domain\r\n";
    const sampleRows = isFaculty
      ? "faculty1@kiit.ac.in,eligible,*\r\nfaculty2@kiit.ac.in,eligible,web-development\r\nfaculty3@kiit.ac.in,restricted,ai-ml"
      : "student1@kiit.ac.in,eligible,*\r\nstudent2@kiit.ac.in,eligible,web-development\r\nstudent3@kiit.ac.in,ineligible,*";
    
    const blob = new Blob([header + sampleRows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isFaculty ? "faculty_eligibility_template.csv" : "student_eligibility_template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePreview = async () => {
    if (!file) {
      setMessage({ text: "Please select a CSV or XLSX file to upload.", type: "error" });
      return;
    }
    if (!selectedCycle) {
      setMessage({ text: "Please select an Academic Cycle from the dropdown at the top right.", type: "error" });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("cycle_id", selectedCycle);
      formData.append("operation", "upsert");
      formData.append("preview", "true");
      formData.append("file", file);
      const endpoint = `/api/ams/eligibility/import${activeTab === "faculty" ? "-faculty" : ""}`;
      const res = await fetch(endpoint, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview validation failed");
      setPreview(data);
      if (data.error_count === 0) {
        setMessage({ text: `Validation passed! ${data.valid_count} valid row(s) ready to commit. Click Commit to proceed.`, type: "success" });
      } else {
        setMessage({ text: `Validation completed with ${data.error_count} error(s). Review errors below before committing.`, type: "error" });
      }
    } catch (e: any) {
      setMessage({ text: e.message || "Failed to validate file", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!file) {
      setMessage({ text: "Please select a CSV or XLSX file to upload.", type: "error" });
      return;
    }
    if (!selectedCycle) {
      setMessage({ text: "Please select an Academic Cycle from the dropdown at the top right.", type: "error" });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("cycle_id", selectedCycle);
      formData.append("operation", "upsert");
      formData.append("file", file);
      const endpoint = `/api/ams/eligibility/import${activeTab === "faculty" ? "-faculty" : ""}`;
      const res = await fetch(endpoint, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Commit failed");
      setMessage({ text: `${activeTab === "student" ? "Student" : "Faculty"} eligibility imported successfully. Inserted: ${data.inserted || 0}, Updated: ${data.updated || 0}.`, type: "success" });
      setPreview(null);
      setFile(null);
      await fetchLists(selectedCycle, activeTab);
    } catch (e: any) {
      setMessage({ text: e.message || "Failed to commit import", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const renderDomains = (isAll: boolean, allowed: string[]) => {
    if (isAll || !allowed || allowed.length === 0 || allowed.includes("*")) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 rounded-lg border border-emerald-200">
          <Globe className="w-3.5 h-3.5" /> All Domains (*)
        </span>
      );
    }
    return (
      <div className="flex flex-wrap gap-1">
        {allowed.map((d: string, idx: number) => (
          <span key={idx} className="px-2 py-0.5 text-xs font-medium text-slate-700 bg-slate-100 rounded border border-slate-200">
            {d}
          </span>
        ))}
      </div>
    );
  };

  const renderRoleBadge = (item: any) => {
    if (!item.is_registered_in_main) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-slate-600 bg-slate-100 rounded border border-slate-200">
          <UserX className="w-3 h-3 text-slate-400" /> Directory only (no Main account)
        </span>
      );
    }
    if (!item.is_role_match) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-amber-700 bg-amber-50 rounded border border-amber-200">
          <ShieldAlert className="w-3 h-3 text-amber-600" /> Role: {item.main_role || 'Unknown'} (Mismatch)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded border border-emerald-200">
        <UserCheck className="w-3 h-3 text-emerald-600" /> Registered in Main SkillLinkr
      </span>
    );
  };

  const currentRecords = activeTab === "student" ? students : faculty;

  return (
    <div className="space-y-6">
      {/* HEADER & ACTIVE CYCLE DROPDOWN */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Students & Faculty Eligibility</h2>
          <p className="text-sm text-[#6b6b80] mt-1">Manage academic cycle participation and access permissions.</p>
        </div>
        <div className="relative min-w-[300px]">
          <select 
            className="w-full bg-white border border-[#d4d4dc] text-sm rounded-xl px-4 py-2.5 text-[#1a1a2e] appearance-none focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm font-medium cursor-pointer"
            value={selectedCycle} onChange={e => setSelectedCycle(e.target.value)}
          >
            <option value="" disabled>Select Active Academic Cycle</option>
            {(activeCycles.length > 0 ? activeCycles : cycles)?.map(c => (
              <option key={c.id} value={c.id}>
                {c.name || `${c.university_domain} Cycle`} {c.status === "active" || c.status === "open" ? "(Active)" : "(Inactive)"}
              </option>
            ))}
          </select>
          <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
            <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
          </div>
        </div>
      </div>

      {/* MAIN CONTAINER */}
      <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm">
        
        {/* TOP TABS: STUDENT vs FACULTY */}
        <div className="border-b border-[#d4d4dc] bg-[#f7f7f9]/50 flex">
          <button 
            onClick={() => setActiveTab("student")} 
            className={`flex-1 py-4 text-sm font-bold text-center border-b-2 transition-colors ${activeTab === "student" ? "border-[#10b981] text-[#1a1a2e] bg-white" : "border-transparent text-[#6b6b80] hover:text-[#1a1a2e]"}`}
          >
            Student Eligibility
          </button>
          <button 
            onClick={() => setActiveTab("faculty")} 
            className={`flex-1 py-4 text-sm font-bold text-center border-b-2 transition-colors ${activeTab === "faculty" ? "border-[#10b981] text-[#1a1a2e] bg-white" : "border-transparent text-[#6b6b80] hover:text-[#1a1a2e]"}`}
          >
            Faculty Eligibility
          </button>
        </div>
        
        <div className="p-6 md:p-8 space-y-8">
          
          {/* SUB-MODE TOGGLE BUTTONS */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setInputMode("manual")}
              className={`px-4 py-2 text-xs font-bold rounded-xl border transition-all flex items-center gap-2 ${
                inputMode === "manual"
                  ? "bg-white text-indigo-700 border-indigo-200 shadow-sm ring-1 ring-indigo-500/20"
                  : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70"
              }`}
            >
              <UserPlus className="w-4 h-4 text-indigo-600" />
              Add Manually (One by One)
            </button>
            <button
              onClick={() => setInputMode("bulk")}
              className={`px-4 py-2 text-xs font-bold rounded-xl border transition-all flex items-center gap-2 ${
                inputMode === "bulk"
                  ? "bg-white text-indigo-700 border-indigo-200 shadow-sm ring-1 ring-indigo-500/20"
                  : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70"
              }`}
            >
              <Upload className="w-4 h-4 text-indigo-600" />
              Bulk File Import (CSV / XLSX)
            </button>
          </div>

          {/* ALERT MESSAGES BANNER */}
          {message && (
            <div className={`p-4 rounded-xl text-sm flex items-start gap-3 border ${message.type === "error" ? "bg-red-50 text-red-800 border-red-200" : "bg-emerald-50 text-emerald-800 border-emerald-200"}`}>
              {message.type === "error" ? <AlertCircle className="w-5 h-5 shrink-0 text-red-600" /> : <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />}
              <span className="font-medium">{message.text}</span>
            </div>
          )}

          {/* MANUAL ADD FORM */}
          {inputMode === "manual" && (
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 space-y-4">
              <div>
                <h3 className="font-bold text-[#1a1a2e] flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-indigo-600" />
                  Add {activeTab === "student" ? "Student" : "Faculty"} Manually
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Enter email, role configuration, and domain access for a single {activeTab}.
                </p>
              </div>

              <form onSubmit={handleAddManual} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div className="md:col-span-1">
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">User Email *</label>
                  <input
                    type="email"
                    required
                    placeholder={`${activeTab}@kiit.ac.in`}
                    value={manualEmail}
                    onChange={e => setManualEmail(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                  />
                </div>

                {activeTab === "student" ? (
                  <div className="md:col-span-1">
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Eligibility Status</label>
                    <select
                      value={manualStatus}
                      onChange={e => setManualStatus(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                    >
                      <option value="active">Eligible (Active)</option>
                      <option value="ineligible">Ineligible</option>
                      <option value="withdrawn">Withdrawn</option>
                    </select>
                  </div>
                ) : (
                  <div className="md:col-span-1">
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Visibility Mode</label>
                    <select
                      value={manualAudience}
                      onChange={e => setManualAudience(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                    >
                      <option value="ALL_ELIGIBLE">All Matching Students</option>
                      <option value="SELECTED_STUDENTS">Selected Students Only</option>
                    </select>
                  </div>
                )}

                <div className="md:col-span-1">
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-semibold text-slate-600">Allowed Domains</label>
                    <span className="text-[10px] text-slate-400 font-medium">* = All</span>
                  </div>
                  <input
                    type="text"
                    placeholder="* or web-development, ai-ml, Other"
                    value={manualDomains}
                    onChange={e => setManualDomains(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    <button type="button" onClick={() => setManualDomains("*")} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors">* (All)</button>
                    <button type="button" onClick={() => { if (!manualDomains || manualDomains === "*") setManualDomains("Other"); else if (!manualDomains.toLowerCase().includes("other")) setManualDomains(manualDomains + ", Other"); }} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-purple-100 hover:bg-purple-200 text-purple-700 transition-colors">+ Other</button>
                    <button type="button" onClick={() => { if (!manualDomains || manualDomains === "*") setManualDomains("AI/ML"); else if (!manualDomains.includes("AI/ML")) setManualDomains(manualDomains + ", AI/ML"); }} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-blue-100 hover:bg-blue-200 text-blue-700 transition-colors">+ AI/ML</button>
                    <button type="button" onClick={() => { if (!manualDomains || manualDomains === "*") setManualDomains("Web Development"); else if (!manualDomains.includes("Web Development")) setManualDomains(manualDomains + ", Web Development"); }} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-700 transition-colors">+ Web Dev</button>
                  </div>
                </div>

                <div className="md:col-span-1">
                  <button
                    type="submit"
                    disabled={submittingManual || !selectedCycle}
                    className="w-full bg-[#10b981] hover:bg-teal-700 text-white font-semibold py-2 px-4 rounded-xl text-sm transition-colors shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {submittingManual ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Add {activeTab === "student" ? "Student" : "Faculty"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* BULK FILE IMPORT */}
          {inputMode === "bulk" && (
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                  <h3 className="font-bold text-[#1a1a2e]">Bulk Import {activeTab === "student" ? "Students" : "Faculty"}</h3>
                  <p className="text-xs text-slate-500 mt-1">Upload a CSV or XLSX file containing required columns: <strong className="text-slate-700">email, eligibility, domain</strong></p>
                </div>
                <button onClick={downloadTemplate} className="px-4 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors flex items-center gap-2">
                  <Download className="w-4 h-4" /> Download Template
                </button>
              </div>
              
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <label className="flex-1 cursor-pointer w-full">
                  <div className="flex items-center justify-center w-full px-4 py-6 border-2 border-dashed border-slate-300 rounded-xl hover:bg-slate-100 transition-colors bg-white">
                    <div className="flex flex-col items-center gap-2">
                      <Upload className="w-6 h-6 text-slate-400" />
                      <span className="text-sm font-medium text-slate-600">{file ? file.name : "Choose CSV or XLSX File"}</span>
                    </div>
                    <input type="file" accept=".csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={handleUpload} className="hidden" />
                  </div>
                </label>
                
                <div className="flex sm:flex-col gap-2 w-full sm:w-auto">
                  <button 
                    onClick={handlePreview} 
                    disabled={loading || !file} 
                    className="flex-1 px-6 py-3 bg-white border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-colors text-sm shadow-sm flex items-center justify-center gap-2"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />} Preview
                  </button>
                  <button 
                    onClick={handleCommit} 
                    disabled={loading || !file} 
                    className="flex-1 px-6 py-3 bg-[#10b981] text-white font-semibold rounded-xl hover:bg-teal-700 disabled:opacity-50 transition-colors text-sm shadow-sm flex items-center justify-center gap-2"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Commit
                  </button>
                </div>
              </div>

              {preview && (
                <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm text-sm">
                  <div className="bg-slate-50 p-4 border-b border-slate-200 flex gap-6">
                    <div>
                      <span className="text-slate-500 font-medium">Valid Rows: </span>
                      <span className="font-bold text-emerald-600">{preview.valid_count}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-medium">Errors: </span>
                      <span className="font-bold text-red-600">{preview.error_count}</span>
                    </div>
                  </div>
                  {preview.errors?.length > 0 && (
                    <div className="p-4">
                      <p className="font-bold text-red-700 mb-2 text-xs uppercase tracking-wider">Validation Errors</p>
                      <ul className="text-red-600 space-y-1">
                        {preview.errors.slice(0, 10).map((e: any, i: number) => (
                          <li key={i} className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                            Row {e.row} ({e.email}): {e.error}
                          </li>
                        ))}
                        {preview.errors.length > 10 && <li className="text-xs text-red-400 italic mt-2">...and {preview.errors.length - 10} more errors</li>}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* CURRENT ELIGIBLE ROSTER TABLE */}
          <div>
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-[#1a1a2e] text-lg">
                Current Eligible {activeTab === "student" ? "Students" : "Faculty"}
              </h3>
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
                Total: {currentRecords.length} record(s)
              </span>
            </div>
            
            {!selectedCycle ? (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-12 flex flex-col items-center text-center">
                <FileSpreadsheet className="w-12 h-12 text-slate-300 mb-4" />
                <h4 className="font-bold text-slate-700 mb-1">No Cycle Selected</h4>
                <p className="text-sm text-slate-500">Select an Academic Cycle to manage Student and Faculty eligibility.</p>
              </div>
            ) : loadingList ? (
              <div className="border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center text-slate-500">
                <Loader2 className="w-8 h-8 animate-spin mb-3 text-indigo-400" />
                <p className="text-sm font-medium">Loading {activeTab} roster...</p>
              </div>
            ) : currentRecords.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-12 flex flex-col items-center text-center">
                <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center shadow-sm mb-4 border border-slate-200">
                  <span className="text-slate-400 text-xl font-bold">0</span>
                </div>
                <h4 className="font-bold text-slate-700 mb-1">Empty Roster</h4>
                <p className="text-sm text-slate-500">No eligible {activeTab}s configured for this cycle yet.</p>
              </div>
            ) : (
              <div className="border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm bg-white">
                <table className="w-full text-left text-sm text-[#1a1a2e]">
                  <thead className="bg-[#f7f7f9] text-xs uppercase font-bold text-[#6b6b80] border-b border-[#d4d4dc]">
                    <tr>
                      <th className="p-3.5 sm:p-4">EMAIL</th>
                      <th className="p-3.5 sm:p-4">ROLE</th>
                      <th className="p-4 hidden md:table-cell">ALLOWED DOMAINS</th>
                      <th className="p-4 hidden md:table-cell">STATUS</th>
                      <th className="p-4 text-right hidden md:table-cell">ACTIONS</th>
                      <th className="p-3.5 sm:p-4 text-right md:hidden w-12" aria-label="Details"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e4e4e8]">
                    {currentRecords.map((item: any) => {
                      const rowKey = item.id || item.email;
                      const isExpanded = !!expandedRows[rowKey];

                      return (
                        <React.Fragment key={rowKey}>
                          <tr 
                            className="hover:bg-[#f7f7f9] transition-colors cursor-pointer md:cursor-default"
                            onClick={() => {
                              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                                setExpandedRows(prev => ({ ...prev, [rowKey]: !prev[rowKey] }));
                              }
                            }}
                          >
                            {/* EMAIL CELL */}
                            <td className="p-3.5 sm:p-4">
                              <div className="min-w-0 pr-1">
                                {item.name ? (
                                  <>
                                    <span className="font-bold text-slate-900 text-sm block truncate" title={item.name}>{item.name}</span>
                                    <span className="block text-xs text-slate-500 font-normal mt-0.5 truncate" title={item.email}>{item.email}</span>
                                  </>
                                ) : (
                                  <span className="font-bold text-slate-900 text-sm block truncate" title={item.email}>{item.email}</span>
                                )}
                              </div>
                            </td>

                            {/* ROLE CELL */}
                            <td className="p-3.5 sm:p-4 whitespace-nowrap">
                              <span className={`px-2.5 py-1 text-xs font-semibold rounded ${
                                activeTab === "student" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"
                              }`}>
                                {activeTab === "student" ? "Student" : "Faculty"}
                              </span>
                              <div className="mt-1 hidden md:block">{renderRoleBadge(item)}</div>
                            </td>

                            {/* ALLOWED DOMAINS CELL (Desktop only) */}
                            <td className="p-4 hidden md:table-cell">
                              {renderDomains(item.is_all_domains, item.allowed_domains)}
                            </td>

                            {/* STATUS CELL (Desktop only) */}
                            <td className="p-4 hidden md:table-cell">
                              {activeTab === "student" ? (
                                <span className={`px-2 py-0.5 text-xs font-bold rounded uppercase ${
                                  item.status === "active" || item.status === "eligible" ? "text-emerald-700 bg-emerald-50 border border-emerald-200" :
                                  item.status === "ineligible" ? "text-red-700 bg-red-50 border border-red-200" :
                                  "text-amber-700 bg-amber-50 border border-amber-200"
                                }`}>
                                  {item.status || "ELIGIBLE"}
                                </span>
                              ) : (
                                <div className="flex flex-col gap-1">
                                  <span className="px-2 py-0.5 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded uppercase w-max">
                                    {item.audience_type || "ALL_ELIGIBLE"}
                                  </span>
                                  {item.access_status && (
                                    <span className={`px-2 py-0.5 text-xs font-bold rounded uppercase w-max ${
                                      item.access_status === "active" ? "text-emerald-700 bg-emerald-50" : "text-red-700 bg-red-50"
                                    }`}>
                                      Access: {item.access_status}
                                    </span>
                                  )}
                                  {item.verification_status && (
                                    <span className={`px-2 py-0.5 text-xs font-bold rounded uppercase w-max ${
                                      item.verification_status === "verified" ? "text-emerald-700 bg-emerald-50" : 
                                      item.verification_status === "revoked" ? "text-red-700 bg-red-50" : "text-amber-700 bg-amber-50"
                                    }`}>
                                      Verif: {item.verification_status}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            {/* ACTIONS CELL (Desktop only) */}
                            <td className="p-4 text-right hidden md:table-cell">
                              <div className="flex items-center justify-end gap-2">
                                {activeTab === "faculty" && (
                                  <>
                                    {item.access_status === "active" ? (
                                      <button
                                        onClick={() => handleFacultyLifecycle(item.faculty_id, item.email, "disable_access")}
                                        className="px-2 py-1 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors"
                                        title="Disable Global Access"
                                      >
                                        DISABLE
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => handleFacultyLifecycle(item.faculty_id, item.email, "enable_access")}
                                        className="px-2 py-1 text-xs font-bold bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded transition-colors"
                                        title="Re-enable Global Access"
                                      >
                                        ENABLE
                                      </button>
                                    )}
                                    {item.verification_status === "verified" && (
                                      <button
                                        onClick={() => handleFacultyLifecycle(item.faculty_id, item.email, "revoke_verification")}
                                        className="px-2 py-1 text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-800 rounded transition-colors"
                                        title="Revoke Verification"
                                      >
                                        REVOKE
                                      </button>
                                    )}
                                  </>
                                )}
                                <button
                                  onClick={() => openEditModal(item)}
                                  className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors border border-transparent hover:border-slate-200"
                                  title="Edit Record"
                                >
                                  <Edit2 className="w-4 h-4 text-indigo-600" />
                                </button>
                                <button
                                  disabled={deletingId === item.id}
                                  onClick={() => handleDelete(item.id, item.email)}
                                  className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50 border border-transparent hover:border-red-200"
                                  title="Delete Record"
                                >
                                  {deletingId === item.id ? <Loader2 className="w-4 h-4 animate-spin text-red-500" /> : <Trash2 className="w-4 h-4 text-slate-400 hover:text-red-500" />}
                                </button>
                              </div>
                            </td>

                            {/* DROPDOWN TOGGLE BUTTON CELL (Mobile only) */}
                            <td className="p-3.5 sm:p-4 text-right md:hidden whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedRows(prev => ({ ...prev, [rowKey]: !prev[rowKey] }));
                                }}
                                className={`p-2 rounded-lg border transition-all inline-flex items-center justify-center ${
                                  isExpanded 
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-300 shadow-sm" 
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 border-slate-200"
                                }`}
                                title={isExpanded ? "Collapse details" : "Expand complete information"}
                              >
                                {isExpanded ? <ChevronUp className="w-4 h-4 text-emerald-600" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
                              </button>
                            </td>
                          </tr>

                          {/* Accordion dropdown card for phone view */}
                          {isExpanded && (
                            <tr className="md:hidden bg-slate-50/80 border-b border-[#e4e4e8] animate-in fade-in duration-150">
                              <td colSpan={3} className="p-3.5 sm:p-4">
                                <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm space-y-3.5">
                                  {/* 1. Origin (self/AMS) */}
                                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Origin</span>
                                    <span className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold rounded-md border ${
                                      (item.account_origin === "ams" || item.source_system === "ams")
                                        ? "bg-amber-50 text-amber-700 border-amber-200"
                                        : "bg-blue-50 text-blue-700 border-blue-200"
                                    }`}>
                                      {(item.account_origin === "ams" || item.source_system === "ams") ? "AMS" : "Self"}
                                    </span>
                                  </div>

                                  {/* 2. Verification */}
                                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Verification</span>
                                    <div>{renderRoleBadge(item)}</div>
                                  </div>

                                  {/* 3. Allowed Domains */}
                                  <div className="border-b border-slate-100 pb-2.5">
                                    <span className="text-[11px] font-bold text-slate-400 block uppercase tracking-wider mb-1.5">Allowed Domains</span>
                                    <div>
                                      {renderDomains(item.is_all_domains, item.allowed_domains)}
                                    </div>
                                  </div>

                                  {/* 4. Cycle Eligibility / Status */}
                                  <div className="border-b border-slate-100 pb-2.5">
                                    <span className="text-[11px] font-bold text-slate-400 block uppercase tracking-wider mb-1.5">Status</span>
                                    {activeTab === "student" ? (
                                      <span className={`inline-block px-2.5 py-1 text-xs font-bold rounded uppercase ${
                                        item.status === "active" || item.status === "eligible" ? "text-emerald-700 bg-emerald-50 border border-emerald-200" :
                                        item.status === "ineligible" ? "text-red-700 bg-red-50 border border-red-200" :
                                        "text-amber-700 bg-amber-50 border border-amber-200"
                                      }`}>
                                        {item.status || "ELIGIBLE"}
                                      </span>
                                    ) : (
                                      <div className="flex flex-wrap gap-2 items-center">
                                        <span className="px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded uppercase">
                                          Visibility: {item.audience_type || "ALL_ELIGIBLE"}
                                        </span>
                                        {item.access_status && (
                                          <span className={`px-2.5 py-1 text-xs font-bold rounded uppercase ${
                                            item.access_status === "active" ? "text-emerald-700 bg-emerald-50 border border-emerald-200" : "text-red-700 bg-red-50 border border-red-200"
                                          }`}>
                                            Access: {item.access_status}
                                          </span>
                                        )}
                                        {item.verification_status && (
                                          <span className={`px-2.5 py-1 text-xs font-bold rounded uppercase ${
                                            item.verification_status === "verified" ? "text-emerald-700 bg-emerald-50 border border-emerald-200" : 
                                            item.verification_status === "revoked" ? "text-red-700 bg-red-50 border border-red-200" : "text-amber-700 bg-amber-50 border border-amber-200"
                                          }`}>
                                            Verification: {item.verification_status}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {/* 5. Actions */}
                                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Actions</span>
                                    <div className="flex flex-wrap items-center gap-2">
                                      {activeTab === "faculty" && (
                                        <>
                                          {item.access_status === "active" ? (
                                            <button
                                              onClick={() => handleFacultyLifecycle(item.faculty_id, item.email, "disable_access")}
                                              className="px-2.5 py-1.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
                                            >
                                              Disable Access
                                            </button>
                                          ) : (
                                            <button
                                              onClick={() => handleFacultyLifecycle(item.faculty_id, item.email, "enable_access")}
                                              className="px-2.5 py-1.5 text-xs font-bold bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded-lg transition-colors"
                                            >
                                              Enable Access
                                            </button>
                                          )}
                                          {item.verification_status === "verified" && (
                                            <button
                                              onClick={() => handleFacultyLifecycle(item.faculty_id, item.email, "revoke_verification")}
                                              className="px-2.5 py-1.5 text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-800 rounded-lg transition-colors"
                                            >
                                              Revoke Verif
                                            </button>
                                          )}
                                        </>
                                      )}
                                      <button
                                        onClick={() => openEditModal(item)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" /> Edit
                                      </button>
                                      <button
                                        disabled={deletingId === item.id}
                                        onClick={() => handleDelete(item.id, item.email)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-50"
                                      >
                                        {deletingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Remove
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      </div>

      {/* EDIT MODAL */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-[#1a1a2e] text-lg">Edit {activeTab === "student" ? "Student" : "Faculty"} Record</h3>
                <p className="text-xs text-slate-500 mt-0.5">{editingItem.email}</p>
              </div>
              <button 
                onClick={() => setEditingItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {activeTab === "student" ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Eligibility Status</label>
                  <select
                    value={editStatus}
                    onChange={e => setEditStatus(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                  >
                    <option value="active">Eligible (Active)</option>
                    <option value="ineligible">Ineligible</option>
                    <option value="withdrawn">Withdrawn</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Visibility Mode</label>
                  <select
                    value={editAudience}
                    onChange={e => setEditAudience(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                  >
                    <option value="ALL_ELIGIBLE">All Matching Students</option>
                    <option value="SELECTED_STUDENTS">Selected Students Only</option>
                  </select>
                </div>
              )}

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-semibold text-slate-600">Allowed Domains</label>
                  <span className="text-[10px] text-slate-400 font-medium">* = All</span>
                </div>
                <input
                  type="text"
                  value={editDomains}
                  onChange={e => setEditDomains(e.target.value)}
                  placeholder="* or domain1, domain2, Other"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  <button type="button" onClick={() => setEditDomains("*")} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors">* (All)</button>
                  <button type="button" onClick={() => { if (!editDomains || editDomains === "*") setEditDomains("Other"); else if (!editDomains.toLowerCase().includes("other")) setEditDomains(editDomains + ", Other"); }} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-purple-100 hover:bg-purple-200 text-purple-700 transition-colors">+ Other</button>
                  <button type="button" onClick={() => { if (!editDomains || editDomains === "*") setEditDomains("AI/ML"); else if (!editDomains.includes("AI/ML")) setEditDomains(editDomains + ", AI/ML"); }} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-blue-100 hover:bg-blue-200 text-blue-700 transition-colors">+ AI/ML</button>
                  <button type="button" onClick={() => { if (!editDomains || editDomains === "*") setEditDomains("Web Development"); else if (!editDomains.includes("Web Development")) setEditDomains(editDomains + ", Web Development"); }} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-700 transition-colors">+ Web Dev</button>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                disabled={savingEdit}
                className="px-5 py-2 text-sm font-semibold text-white bg-[#10b981] hover:bg-teal-700 rounded-xl transition-colors shadow-sm flex items-center gap-2 disabled:opacity-50"
              >
                {savingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


