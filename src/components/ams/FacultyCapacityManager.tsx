"use client";

import React, { useState, useEffect } from "react";
import { 
  Users, Plus, Search, Filter, CheckCircle, AlertCircle, 
  Edit3, Trash2, Shield, Lock, Eye, BookOpen, Clock, Calendar, Download,
  Upload, CheckCircle2, Loader2, ChevronDown, ChevronUp
} from "lucide-react";

interface FacultyCapacityManagerProps {
  cycles: any[];
}

export function FacultyCapacityManager({ cycles }: FacultyCapacityManagerProps) {
  const [offerings, setOfferings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCycleId, setSelectedCycleId] = useState<string>("");
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingOffering, setEditingOffering] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [addMode, setAddMode] = useState<"manual" | "import">("manual");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [cycleEligibleFaculty, setCycleEligibleFaculty] = useState<any[]>([]);
  const [loadingEligibleFaculty, setLoadingEligibleFaculty] = useState(false);

  // Form State
  const [facultyEmail, setFacultyEmail] = useState("");
  const [cycleId, setCycleId] = useState("");
  const [capacityMode, setCapacityMode] = useState<"GROUPS" | "INDIVIDUAL">("GROUPS");
  const [maxGroups, setMaxGroups] = useState<number>(5);
  const [minStudentsPerGroup, setMinStudentsPerGroup] = useState<number>(2);
  const [maxStudentsPerGroup, setMaxStudentsPerGroup] = useState<number>(4);
  const [maxIndividualStudents, setMaxIndividualStudents] = useState<number>(10);
  const [maxTotalStudents, setMaxTotalStudents] = useState<number>(20);
  const [isOpen, setIsOpen] = useState<boolean>(true);

  const activeCycles = (cycles || []).filter(
    (c) => c.status === "active" || c.status === "open"
  );

  const currentCycleObj = cycles.find(c => c.id === (cycleId || selectedCycleId)) || activeCycles[0] || (cycles.length > 0 ? cycles[0] : null);

  // Auto-select active cycle on mount or when cycles change
  useEffect(() => {
    if (activeCycles.length > 0) {
      if (!selectedCycleId || !activeCycles.some(c => c.id === selectedCycleId)) {
        setSelectedCycleId(activeCycles[0].id);
      }
    } else if (cycles && cycles.length > 0 && !selectedCycleId) {
      setSelectedCycleId(cycles[0].id);
    }
  }, [cycles]);

  useEffect(() => {
    if (selectedCycleId) {
      fetchFacultyCapacity(selectedCycleId);
    } else {
      setOfferings([]);
      setLoading(false);
    }
  }, [selectedCycleId]);

  const fetchFacultyCapacity = async (targetCycle = selectedCycleId, silent = false) => {
    if (!targetCycle) return;
    try {
      if (!silent) setLoading(true);
      const res = await fetch(`/api/ams/faculty-capacity?cycle_id=${targetCycle}`, {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        },
        cache: 'no-store'
      });
      const data = await res.json();
      if (res.ok) {
        setOfferings(data.faculty_offerings || []);
      } else {
        setMessage({ text: data.error || "Failed to load faculty capacity records", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "Network error fetching faculty capacity", type: "error" });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedCycleId) return;
    const refresh = () => { if (document.visibilityState === "visible") void fetchFacultyCapacity(selectedCycleId, true); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const interval = window.setInterval(refresh, 5000);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(interval);
    };
  }, [selectedCycleId]);

  const downloadTemplate = () => {
    const csvContent = [
      "email,capacity_mode,total_cap,max_groups,min_student,max_student",
      "faculty1@kiit.ac.in,GROUPS,20,5,2,4",
      "faculty2@kiit.ac.in,INDIVIDUAL,10,NA,NA,NA",
    ].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "faculty_capacity_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const fetchEligibleFacultyForCycle = async (cId: string) => {
    if (!cId) {
      setCycleEligibleFaculty([]);
      return;
    }
    setLoadingEligibleFaculty(true);
    try {
      const res = await fetch(`/api/ams/eligibility/faculty?cycle_id=${encodeURIComponent(cId)}`);
      if (res.ok) {
        const data = await res.json();
        setCycleEligibleFaculty(Array.isArray(data) ? data : []);
      } else {
        setCycleEligibleFaculty([]);
      }
    } catch {
      setCycleEligibleFaculty([]);
    } finally {
      setLoadingEligibleFaculty(false);
    }
  };

  const handleOpenAddModal = (mode: "manual" | "import" = "manual") => {
    setEditingOffering(null);
    setAddMode(mode);
    setImportFile(null);
    setPreview(null);
    setFacultyEmail("");
    const targetCycle = selectedCycleId || (cycles.length > 0 ? cycles[0].id : "");
    setCycleId(targetCycle);
    if (targetCycle) fetchEligibleFacultyForCycle(targetCycle);
    setCapacityMode("GROUPS");
    setMaxGroups(5);
    setMinStudentsPerGroup(2);
    setMaxStudentsPerGroup(4);
    setMaxIndividualStudents(10);
    setMaxTotalStudents(20);
    setIsOpen(true);
    setShowModal(true);
  };

  const handleOpenEditModal = (offering: any) => {
    setEditingOffering(offering);
    setAddMode("manual");
    setImportFile(null);
    setPreview(null);
    setFacultyEmail(offering.faculty_email || offering.faculty_id || "");
    setCycleId(offering.cycle_id || (cycles.length > 0 ? cycles[0].id : ""));
    setCapacityMode(offering.capacity_mode || "GROUPS");
    setMaxGroups(offering.max_groups ?? 5);
    setMinStudentsPerGroup(offering.min_students_per_group ?? 2);
    setMaxStudentsPerGroup(offering.max_students_per_group ?? 4);
    setMaxIndividualStudents(offering.max_individual_students ?? 10);
    setMaxTotalStudents(offering.max_total_students ?? 20);
    setIsOpen(offering.is_open ?? true);
    setShowModal(true);
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setImportFile(e.target.files[0]);
      setPreview(null);
      setMessage(null);
    }
  };

  const handlePreview = async () => {
    if (!importFile) {
      setMessage({ text: "Please select a CSV or XLSX file to preview.", type: "error" });
      return;
    }
    const targetCycle = cycleId || selectedCycleId;
    if (!targetCycle) {
      setMessage({ text: "Please select an Academic Cycle first.", type: "error" });
      return;
    }
    setImportLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("cycle_id", targetCycle);
      formData.append("preview", "true");
      formData.append("file", importFile);
      const res = await fetch("/api/ams/faculty-capacity/import", {
        method: "POST",
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview validation failed");
      setPreview(data);
      if (data.error_count === 0) {
        setMessage({ 
          text: `Validation passed! ${data.valid_count} valid row(s) ready to commit. Click Commit to proceed.`, 
          type: "success" 
        });
      } else {
        setMessage({ 
          text: `Validation completed with ${data.error_count} error(s). Review errors below before committing.`, 
          type: "error" 
        });
      }
    } catch (e: any) {
      setMessage({ text: e.message || "Failed to validate file", type: "error" });
    } finally {
      setImportLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!importFile) {
      setMessage({ text: "Please select a CSV or XLSX file to commit.", type: "error" });
      return;
    }
    const targetCycle = cycleId || selectedCycleId;
    if (!targetCycle) {
      setMessage({ text: "Please select an Academic Cycle first.", type: "error" });
      return;
    }
    setImportLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("cycle_id", targetCycle);
      formData.append("file", importFile);
      const res = await fetch("/api/ams/faculty-capacity/import", {
        method: "POST",
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Commit failed");
      setMessage({ 
        text: data.message || `Faculty capacity imported successfully for ${data.successfulCount || 0} faculty member(s).`, 
        type: "success" 
      });
      setPreview(null);
      setImportFile(null);
      setShowModal(false);
      if (targetCycle !== selectedCycleId) {
        setSelectedCycleId(targetCycle);
      } else {
        await fetchFacultyCapacity(targetCycle);
      }
    } catch (e: any) {
      setMessage({ text: e.message || "Failed to commit import", type: "error" });
    } finally {
      setImportLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedCycle = cycles.find(c => c.id === cycleId) || (cycles.length > 0 ? cycles[0] : null);
    if (!selectedCycle && !cycleId) {
      setMessage({ text: "Please select an active academic cycle", type: "error" });
      return;
    }

    try {
      setSaving(true);
      setMessage(null);

      if (!facultyEmail) {
        setMessage({ text: "Please enter at least one faculty email address", type: "error" });
        setSaving(false);
        return;
      }

      const emailsArray = facultyEmail.split(/[,|]/).map(e => e.trim().toLowerCase()).filter(Boolean);

      const payload = {
        faculty_ids: emailsArray,
        cycle_id: cycleId || (selectedCycle ? selectedCycle.id : null),
        academic_module_id: selectedCycle ? selectedCycle.academic_module_id : null,
        academic_period_id: selectedCycle ? selectedCycle.academic_period_id : null,
        capacity_mode: capacityMode,
        max_groups: capacityMode === "GROUPS" ? Number(maxGroups) : null,
        min_students_per_group: capacityMode === "GROUPS" ? Number(minStudentsPerGroup) : null,
        max_students_per_group: capacityMode === "GROUPS" ? Number(maxStudentsPerGroup) : null,
        max_individual_students: capacityMode === "INDIVIDUAL" ? Number(maxIndividualStudents) : null,
        max_total_students: Number(maxTotalStudents),
        is_open: isOpen
      };

      const res = await fetch(`/api/ams/faculty-capacity?cycle_id=${selectedCycleId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await res.json();

      if (res.ok) {
        setMessage({ text: data.message || `Faculty capacity successfully ${editingOffering ? "updated" : "created"}`, type: "success" });
        setShowModal(false);
        fetchFacultyCapacity();
      } else {
        const detailedError = Array.isArray(data.details) && data.details.length > 0
          ? data.details.map((detail: any) => `${detail.email}: ${detail.error}`).join("; ")
          : null;
        setMessage({ text: detailedError || data.error || "Failed to save faculty capacity configuration", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "An error occurred while saving", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCapacity = async (offering: any) => {
    const name = offering.faculty_name || offering.faculty_email || offering.faculty_id;
    if (!window.confirm(`Are you sure you want to remove capacity for ${name}?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/ams/faculty-capacity?id=${encodeURIComponent(offering.id)}&cycle_id=${encodeURIComponent(offering.cycle_id)}&faculty_id=${encodeURIComponent(offering.faculty_email || offering.faculty_id)}`, {
        method: "DELETE"
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({ text: data.message || "Faculty capacity record removed successfully", type: "success" });
        await fetchFacultyCapacity(selectedCycleId);
      } else {
        setMessage({ text: data.error || "Failed to remove capacity record", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to delete capacity record", type: "error" });
    }
  };

  const filteredOfferings = offerings.filter(off => {
    const fId = (off.faculty_email || off.faculty_id || "").toLowerCase();
    const fName = (off.faculty_name || "").toLowerCase();
    const query = search.toLowerCase();
    const matchesSearch = fId.includes(query) || fName.includes(query);
    const matchesCycle = !selectedCycleId || off.cycle_id === selectedCycleId;
    return matchesSearch && matchesCycle;
  });

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Faculty Capacity Settings</h2>
          <p className="text-sm text-[#6b6b80] mt-1">
            Configure mentorship group limits and total student caps per faculty member.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => handleOpenAddModal("manual")}
            disabled={!selectedCycleId}
            className="px-4 py-2.5 bg-[#10b981] hover:bg-teal-700 text-[#ffffff] text-sm font-semibold rounded-xl transition-all shadow-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" /> Add Capacity
          </button>
          <button
            onClick={() => handleOpenAddModal("import")}
            disabled={!selectedCycleId}
            className="px-4 py-2.5 bg-white border border-[#d4d4dc] hover:bg-[#f7f7f9] text-[#1a1a2e] text-sm font-semibold rounded-xl transition-all shadow-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Upload className="w-4 h-4 text-[#10b981]" /> Bulk Import
          </button>
          <button
            onClick={() => { if (selectedCycleId) window.location.href = `/api/ams/exports?type=faculty-capacity&cycle_id=${selectedCycleId}` }}
            disabled={!selectedCycleId}
            className="px-4 py-2.5 bg-[#f7f7f9] border border-[#d4d4dc] hover:bg-[#eaeaef] text-[#1a1a2e] text-sm font-semibold rounded-xl transition-all shadow-sm flex items-center gap-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> Export Config
          </button>
        </div>
      </div>

      {/* Notifications */}
      {message && (
        <div className={`p-4 rounded-xl border flex items-center gap-3 text-sm ${
          message.type === "success" 
            ? "bg-emerald-50 border-emerald-200 text-emerald-800" 
            : "bg-rose-50 border-rose-200 text-rose-800"
        }`}>
          {message.type === "success" ? <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" /> : <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />}
          <span className="flex-1">{message.text}</span>
          <button onClick={() => setMessage(null)} className="text-xs font-bold underline ml-2">Dismiss</button>
        </div>
      )}

      {/* Filters & Search */}
      <div className="bg-[#ffffff] border border-[#d4d4dc] p-4 rounded-2xl shadow-sm flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 absolute left-3.5 top-3 text-[#a1a1aa]" />
          <input
            type="text"
            placeholder="Search by faculty email or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl pl-10 pr-4 py-2 text-sm text-[#1a1a2e] focus:bg-[#ffffff] focus:border-[#10b981] outline-none transition-all"
          />
        </div>

        {cycles.length > 0 && (
          <div className="flex items-center gap-2 w-full md:w-auto">
            <Filter className="w-4 h-4 text-[#6b6b80] shrink-0" />
            <select
              value={selectedCycleId}
              onChange={(e) => setSelectedCycleId(e.target.value)}
              className="w-full md:w-64 bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl px-3 py-2 text-sm text-[#1a1a2e] focus:bg-[#ffffff] outline-none"
            >
              <option value="" disabled>Select an Academic Cycle</option>
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>{c.name || `${c.university_domain} Cycle`}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Main Table */}
      <div className="bg-[#ffffff] border border-[#d4d4dc] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-[#d4d4dc] bg-[#f7f7f9]/50 flex justify-between items-center">
          <h3 className="font-bold text-[#1a1a2e]">Faculty Capacity Records</h3>
          <span className="px-2.5 py-1 bg-[#e4e4e8] text-[#1a1a2e] text-xs font-bold rounded-lg">
            {filteredOfferings.length} Total
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-[#6b6b80] text-sm">Loading faculty capacity data...</div>
        ) : filteredOfferings.length === 0 ? (
          <div className="p-12 text-center text-[#6b6b80] text-sm">
            <Users className="w-8 h-8 mx-auto text-[#a1a1aa] mb-3" />
            {!selectedCycleId ? "Please select an Academic Cycle to manage Faculty Capacity." : "No faculty capacity configurations found. Click Add Capacity to set limits."}
          </div>
        ) : (
          <>
            <style dangerouslySetInnerHTML={{ __html: `
              @media (max-width: 1023px) {
                .ams-desktop-capacity-table { display: none !important; }
                .ams-mobile-capacity-list { display: block !important; }
              }
              @media (min-width: 1024px) {
                .ams-desktop-capacity-table { display: block !important; }
                .ams-mobile-capacity-list { display: none !important; }
              }
            ` }} />

            {/* MOBILE / PHONE / SMALL SCREEN VIEW (NO HORIZONTAL SCROLL) */}
            <div className="ams-mobile-capacity-list block lg:hidden divide-y divide-[#e4e4e8]">
              {filteredOfferings.map((offering) => {
                const rowKey = offering.id || offering.faculty_email || offering.faculty_id;
                const isExpanded = !!expandedRows[rowKey];

                return (
                  <div key={rowKey} className="transition-colors">
                    {/* Collapsed main row: ONLY Faculty mail, remaining capacity, and drop-down arrow */}
                    <div 
                      onClick={() => setExpandedRows(prev => ({ ...prev, [rowKey]: !prev[rowKey] }))}
                      className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#f7f7f9]"
                    >
                      {/* 1. Faculty Mail ONLY */}
                      <div className="min-w-0 flex-1">
                        <span 
                          className="font-semibold text-[#1a1a2e] text-xs sm:text-sm block truncate"
                          title={offering.faculty_email || offering.faculty_id}
                        >
                          {offering.faculty_email || offering.faculty_id}
                        </span>
                      </div>

                      {/* 2. Remaining Capacity ONLY */}
                      <div className="shrink-0">
                        <span className={`px-2.5 py-1 text-xs font-bold rounded-md inline-flex items-center gap-1.5 ${
                          (offering.remaining_slots ?? (offering.max_total_students || 20)) > 0 
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}>
                          <Users className="w-3.5 h-3.5 shrink-0" />
                          {offering.remaining_slots !== undefined 
                            ? (offering.remaining_slots > 0 ? `${offering.remaining_slots} slots left` : "0 slots left (Full)") 
                            : (offering.max_total_students ? `${offering.max_total_students} slots left` : "Unlimited")}
                        </span>
                      </div>

                      {/* 3. Drop-down Arrow */}
                      <div className="shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedRows(prev => ({ ...prev, [rowKey]: !prev[rowKey] }));
                          }}
                          className={`p-1.5 rounded-lg border transition-all inline-flex items-center justify-center ${
                            isExpanded 
                              ? "bg-emerald-50 text-emerald-700 border-emerald-300 shadow-sm" 
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200 border-slate-200"
                          }`}
                          title={isExpanded ? "Collapse details" : "Expand rest of details"}
                          aria-label={isExpanded ? "Collapse details" : "Expand rest of details"}
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4 text-emerald-600" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
                        </button>
                      </div>
                    </div>

                    {/* EXPANDED REST OF DETAILS ON PHONE */}
                    {isExpanded && (
                      <div className="p-3.5 sm:p-4 bg-slate-50/80 border-t border-[#e4e4e8]">
                        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm space-y-3.5 text-left">
                          {/* Faculty Name & Academic Scope */}
                          <div className="border-b border-slate-100 pb-2.5">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Faculty & Academic Scope</span>
                            <div className="text-sm font-bold text-[#1a1a2e]">
                              {offering.faculty_name || "Faculty Member"}
                            </div>
                            <div className="text-xs text-[#6b6b80] mt-0.5">
                              {offering.academic_modules?.title || "All Modules"} ({offering.academic_periods?.code || "All Periods"})
                            </div>
                          </div>

                          {/* Capacity Mode */}
                          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Capacity Mode</span>
                            <span className="px-2.5 py-1 text-xs font-bold rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {offering.capacity_mode || "GROUPS"}
                            </span>
                          </div>

                          {/* Group Limits */}
                          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Group Limits</span>
                            <div className="text-xs font-medium text-[#1a1a2e] text-right">
                              {offering.capacity_mode === "INDIVIDUAL" ? (
                                <span className="text-slate-400">N/A (Individual)</span>
                              ) : (
                                <div>
                                  Max <strong className="text-slate-800">{offering.max_groups ?? 5}</strong> groups
                                  <span className="text-slate-500 block text-[11px] mt-0.5">
                                    ({offering.min_students_per_group ?? 2}-{offering.max_students_per_group ?? 4} students/group)
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Max Total Students */}
                          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Max Total Students</span>
                            <span className="text-xs font-bold text-[#1a1a2e]">
                              {offering.max_total_students ? `${offering.max_total_students} students` : "Unlimited"}
                            </span>
                          </div>

                          {/* Assigned Students */}
                          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Assigned Students</span>
                            <div className="text-xs text-right">
                              <span className="font-semibold text-slate-800">{offering.assigned_students_count || 0} students assigned</span>
                              {offering.max_total_students && offering.assigned_students_count > offering.max_total_students && (
                                <span className="text-amber-600 font-semibold block text-[11px]">(Buffer Utilized)</span>
                              )}
                              {offering.capacity_mode === "GROUPS" && offering.assigned_groups_count !== undefined && (
                                <span className="text-slate-500 block text-[11px]">
                                  ({offering.assigned_groups_count} {offering.assigned_groups_count === 1 ? 'group' : 'groups'})
                                </span>
                              )}
                            </div>
                          </div>



                          {/* Status */}
                          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Status</span>
                            {offering.is_open || offering.cycle_status === "active" || offering.cycle_status === "open" ? (
                              <span className="px-2.5 py-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md">
                                Active
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-md">
                                Closed
                              </span>
                            )}
                          </div>

                          {/* Actions / Configure Button */}
                          <div className="pt-2 flex items-center justify-end">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenEditModal(offering);
                              }}
                              className="w-full sm:w-auto px-4 py-2.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                            >
                              <Edit3 className="w-4 h-4" /> Configure Faculty Capacity
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* DESKTOP VIEW - Full 8-Column Table */}
            <div className="ams-desktop-capacity-table hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-sm text-[#1a1a2e]">
                <thead className="bg-[#f7f7f9] text-xs uppercase font-bold text-[#6b6b80] border-b border-[#d4d4dc]">
                  <tr>
                    <th className="p-4">Faculty Member</th>
                    <th className="p-4">Capacity Mode</th>
                    <th className="p-4">Group Limits</th>
                    <th className="p-4">Max Students</th>
                    <th className="p-4 whitespace-nowrap">Remaining Slots</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e8]">
                  {filteredOfferings.map((offering) => {
                    const rowKey = offering.id || offering.faculty_email || offering.faculty_id;
                    return (
                      <tr key={rowKey} className="hover:bg-[#f7f7f9] transition-colors">
                        {/* Faculty Member */}
                        <td className="p-4">
                          {offering.faculty_name ? (
                            <>
                              <div className="font-semibold text-[#1a1a2e]">{offering.faculty_name}</div>
                              <div className="text-xs text-[#6b6b80] mt-0.5">{offering.faculty_email || offering.faculty_id}</div>
                            </>
                          ) : (
                            <div className="font-semibold text-[#1a1a2e]">{offering.faculty_email || offering.faculty_id}</div>
                          )}
                          <div className="text-[11px] font-normal text-[#6b6b80] mt-1">
                            {offering.academic_modules?.title || "All Modules"} ({offering.academic_periods?.code || "All Periods"})
                          </div>
                        </td>

                        {/* Capacity Mode */}
                        <td className="p-4">
                          <span className="px-2.5 py-1 text-xs font-bold rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {offering.capacity_mode || "GROUPS"}
                          </span>
                        </td>

                        {/* Group Limits */}
                        <td className="p-4 text-xs font-medium text-[#6b6b80]">
                          {offering.capacity_mode === "INDIVIDUAL" ? (
                            <span className="text-slate-400">N/A (Individual)</span>
                          ) : (
                            <span>
                              Max <strong>{offering.max_groups ?? 5}</strong> groups 
                              <span className="text-slate-400 block text-[11px] mt-0.5">
                                ({offering.min_students_per_group ?? 2}-{offering.max_students_per_group ?? 4} students/group)
                              </span>
                            </span>
                          )}
                        </td>

                        {/* Max Students */}
                        <td className="p-4 font-semibold text-[#1a1a2e]">
                          {offering.max_total_students ? `${offering.max_total_students} students` : "Unlimited"}
                        </td>

                        {/* Remaining Slots */}
                        <td className="p-4 font-semibold whitespace-nowrap">
                          <span className={`px-2.5 py-1 text-xs font-bold rounded-md inline-flex items-center gap-1.5 ${(offering.remaining_slots ?? (offering.max_total_students || 20)) > 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                            <Users className="w-3.5 h-3.5 shrink-0" />
                            {offering.remaining_slots !== undefined 
                              ? (offering.remaining_slots > 0 ? `${offering.remaining_slots} slots left` : "0 slots left (Full)") 
                              : (offering.max_total_students ? `${offering.max_total_students} slots left` : "Unlimited")}
                          </span>
                          <span className="block text-[11px] text-[#6b6b80] font-normal mt-0.5">
                            {offering.assigned_students_count || 0} students assigned
                            {offering.max_total_students && offering.assigned_students_count > offering.max_total_students && (
                              <span className="text-amber-600 font-semibold ml-1">(Buffer Utilized)</span>
                            )}
                            {offering.capacity_mode === "GROUPS" && offering.assigned_groups_count !== undefined ? ` (${offering.assigned_groups_count} ${offering.assigned_groups_count === 1 ? 'group' : 'groups'})` : ''}
                          </span>
                        </td>



                        {/* Status */}
                        <td className="p-4">
                          {offering.is_open || offering.cycle_status === "active" || offering.cycle_status === "open" ? (
                            <span className="px-2.5 py-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md">
                              Active
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-md">
                              Closed
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenEditModal(offering)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 border border-indigo-200 rounded-lg transition-colors inline-flex items-center gap-1"
                              title="Configure Capacity"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Configure
                            </button>
                            <button
                              onClick={() => handleDeleteCapacity(offering)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors inline-flex items-center gap-1"
                              title="Delete Record"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Configuration Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#ffffff] rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-xl border border-[#d4d4dc] p-6 space-y-6">
            <div className="flex justify-between items-center border-b border-[#d4d4dc] pb-4">
              <h3 className="text-lg font-bold text-[#1a1a2e]">
                {editingOffering ? "Configure Faculty Capacity" : "Add Faculty Capacity"}
              </h3>
              <button onClick={() => setShowModal(false)} className="text-[#6b6b80] hover:text-[#1a1a2e] font-bold text-sm">✕</button>
            </div>

            {!editingOffering && (
              <div className="flex gap-1 border-b border-[#d4d4dc]">
                <button 
                  type="button"
                  onClick={() => { setAddMode("manual"); setPreview(null); }} 
                  className={`px-4 py-2 text-sm font-bold border-b-2 transition-all ${addMode === "manual" ? "border-[#10b981] text-[#1a1a2e]" : "border-transparent text-[#6b6b80] hover:text-[#1a1a2e]"}`}
                >
                  Add Manually
                </button>
                <button 
                  type="button"
                  onClick={() => { setAddMode("import"); setPreview(null); }} 
                  className={`px-4 py-2 text-sm font-bold border-b-2 transition-all ${addMode === "import" ? "border-[#10b981] text-[#1a1a2e]" : "border-transparent text-[#6b6b80] hover:text-[#1a1a2e]"}`}
                >
                  Bulk Import File
                </button>
              </div>
            )}

            {cycles.length > 0 && (
              <div>
                <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider block mb-1">Academic Cycle</label>
                <select
                  value={cycleId}
                  onChange={(e) => { 
                    const next = e.target.value;
                    setCycleId(next); 
                    setPreview(null); 
                    fetchEligibleFacultyForCycle(next);
                  }}
                  className="w-full bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl px-4 py-2.5 text-sm text-[#1a1a2e] focus:bg-[#ffffff] outline-none"
                >
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>{c.name || `${c.university_domain} Cycle`}</option>
                  ))}
                </select>
              </div>
            )}

            {addMode === "import" ? (
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h4 className="font-bold text-[#1a1a2e]">Bulk Import Faculty Capacity</h4>
                    <p className="text-xs text-slate-500 mt-1">
                      Upload a CSV or XLSX file containing headers: <strong className="text-slate-700">email, capacity_mode, total_cap, max_groups, min_student, max_student</strong>
                    </p>
                  </div>
                  <button 
                    type="button"
                    onClick={downloadTemplate} 
                    className="px-4 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors flex items-center gap-2 self-start sm:self-auto shrink-0"
                  >
                    <Download className="w-4 h-4" /> Download Template
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <label className="flex-1 cursor-pointer w-full">
                    <div className="flex items-center justify-center w-full px-4 py-6 border-2 border-dashed border-slate-300 rounded-xl hover:bg-slate-100 transition-colors bg-white">
                      <div className="flex flex-col items-center gap-2">
                        <Upload className="w-6 h-6 text-slate-400" />
                        <span className="text-sm font-medium text-slate-600 truncate max-w-[260px]">
                          {importFile ? importFile.name : "Choose CSV or XLSX File"}
                        </span>
                      </div>
                      <input 
                        type="file" 
                        accept=".csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" 
                        onChange={handleUploadFile} 
                        className="hidden" 
                      />
                    </div>
                  </label>
                  
                  <div className="flex sm:flex-col gap-2 w-full sm:w-auto">
                    <button 
                      type="button"
                      onClick={handlePreview} 
                      disabled={importLoading || !importFile} 
                      className="flex-1 px-6 py-3 bg-white border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-colors text-sm shadow-sm flex items-center justify-center gap-2"
                    >
                      {importLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />} Preview
                    </button>
                    <button 
                      type="button"
                      onClick={handleCommit} 
                      disabled={importLoading || !importFile} 
                      className="flex-1 px-6 py-3 bg-[#10b981] text-white font-semibold rounded-xl hover:bg-teal-700 disabled:opacity-50 transition-colors text-sm shadow-sm flex items-center justify-center gap-2"
                    >
                      {importLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Commit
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
                      <div className="p-4 max-h-48 overflow-y-auto">
                        <p className="font-bold text-red-700 mb-2 text-xs uppercase tracking-wider">Validation Errors</p>
                        <ul className="text-red-600 space-y-1">
                          {preview.errors.slice(0, 10).map((e: any, i: number) => (
                            <li key={i} className="flex items-center gap-2 text-xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0"></span>
                              <span>Row {e.row} ({e.email}): {e.error}</span>
                            </li>
                          ))}
                          {preview.errors.length > 10 && (
                            <li className="text-xs text-red-400 italic mt-2">
                              ...and {preview.errors.length - 10} more errors
                            </li>
                          )}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-4 border-t border-[#d4d4dc]">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-5 py-2.5 bg-[#ffffff] border border-[#d4d4dc] text-[#1a1a2e] text-sm font-bold rounded-xl hover:bg-[#f7f7f9]"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider block mb-1">Faculty Email(s)</label>
                  <textarea
                    required
                    rows={2}
                    placeholder="faculty1@kiit.ac.in, faculty2@kiit.ac.in"
                    value={facultyEmail}
                    onChange={(e) => setFacultyEmail(e.target.value)}
                    disabled={!!editingOffering}
                    className="w-full bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl px-4 py-2.5 text-sm text-[#1a1a2e] focus:bg-[#ffffff] focus:border-[#10b981] outline-none disabled:opacity-50"
                  />
                  {!editingOffering && (
                    <div className="mt-2 space-y-1.5">
                      <p className="text-[11px] text-[#6b6b80]">
                        Only faculty already enrolled in this cycle under <strong>Students & Faculty</strong> can be assigned capacity.
                      </p>
                      {loadingEligibleFaculty ? (
                        <p className="text-xs text-slate-400 italic">Checking cycle faculty eligibility...</p>
                      ) : cycleEligibleFaculty.length > 0 ? (
                        <div>
                          <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                            Enrolled Faculty for this Cycle ({cycleEligibleFaculty.length}):
                          </p>
                          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1.5 bg-slate-50 border border-slate-200 rounded-lg">
                            {cycleEligibleFaculty.map((f: any) => {
                              const email = (f.email || f.faculty_id || "").toLowerCase().trim();
                              const name = f.full_name || f.faculty_name || email;
                              const isSelected = facultyEmail.toLowerCase().includes(email);
                              return (
                                <button
                                  key={email}
                                  type="button"
                                  onClick={() => {
                                    if (isSelected) {
                                      const parts = facultyEmail.split(/[,|]/).map(e => e.trim()).filter(e => e.toLowerCase() !== email.toLowerCase());
                                      setFacultyEmail(parts.join(", "));
                                    } else {
                                      const parts = facultyEmail ? facultyEmail.split(/[,|]/).map(e => e.trim()).filter(Boolean) : [];
                                      parts.push(email);
                                      setFacultyEmail(parts.join(", "));
                                    }
                                  }}
                                  className={`text-xs px-2.5 py-1 rounded-md font-medium border transition-colors ${
                                    isSelected 
                                      ? "bg-emerald-100 text-emerald-800 border-emerald-400 font-bold" 
                                      : "bg-white text-slate-700 border-slate-300 hover:border-slate-400"
                                  }`}
                                >
                                  {isSelected ? "✓ " : "+ "}{name} ({email})
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="text-[12px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                          ⚠️ <strong>No faculty enrolled in this cycle yet.</strong>
                          <br />
                          Please add faculty under <strong>Students & Faculty ➔ Faculty Eligibility</strong> first before configuring capacity.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider block mb-1">Capacity Mode</label>
                    <select
                      value={capacityMode}
                      onChange={(e) => setCapacityMode(e.target.value as any)}
                      className="w-full bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl px-4 py-2.5 text-sm text-[#1a1a2e] focus:bg-[#ffffff] outline-none"
                    >
                      <option value="GROUPS">Groups / Team Mentorship</option>
                      <option value="INDIVIDUAL">Individual Students</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider block mb-1">Total Student Cap</label>
                    <input
                      type="number"
                      min="1"
                      value={maxTotalStudents}
                      onChange={(e) => setMaxTotalStudents(Number(e.target.value))}
                      className="w-full bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl px-4 py-2.5 text-sm text-[#1a1a2e] focus:bg-[#ffffff] outline-none"
                    />
                  </div>
                </div>

                {capacityMode === "GROUPS" && (
                  <div className="p-4 bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl space-y-3">
                    <h4 className="text-xs font-bold text-[#1a1a2e] uppercase tracking-wider">Group Limits</h4>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] text-[#6b6b80] font-medium block">Max Groups</label>
                        <input
                          type="number"
                          min="1"
                          value={maxGroups}
                          onChange={(e) => setMaxGroups(Number(e.target.value))}
                          className="w-full bg-[#ffffff] border border-[#d4d4dc] rounded-lg px-3 py-1.5 text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-[#6b6b80] font-medium block">Min / Group</label>
                        <input
                          type="number"
                          min="1"
                          value={minStudentsPerGroup}
                          onChange={(e) => setMinStudentsPerGroup(Number(e.target.value))}
                          className="w-full bg-[#ffffff] border border-[#d4d4dc] rounded-lg px-3 py-1.5 text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-[#6b6b80] font-medium block">Max / Group</label>
                        <input
                          type="number"
                          min="1"
                          value={maxStudentsPerGroup}
                          onChange={(e) => setMaxStudentsPerGroup(Number(e.target.value))}
                          className="w-full bg-[#ffffff] border border-[#d4d4dc] rounded-lg px-3 py-1.5 text-sm outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}



                <div className="p-3.5 bg-[#f7f7f9] border border-[#d4d4dc] rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-[#1a1a2e] block">Academic Cycle Status</span>
                    <span className="text-[#6b6b80]">Offering availability is determined by the selected Academic Cycle status</span>
                  </div>
                  <span className={`px-2.5 py-1 text-xs font-bold rounded-md ${
                    currentCycleObj?.status === "active" || currentCycleObj?.status === "open"
                      ? "text-emerald-700 bg-emerald-50 border border-emerald-200"
                      : "text-rose-700 bg-rose-50 border border-rose-200"
                  }`}>
                    {currentCycleObj?.status === "active" || currentCycleObj?.status === "open" ? "Active (Open for Applications)" : (currentCycleObj?.status || "Closed")}
                  </span>
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t border-[#d4d4dc]">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2.5 bg-[#ffffff] border border-[#d4d4dc] text-[#1a1a2e] text-sm font-bold rounded-xl hover:bg-[#f7f7f9]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-6 py-2.5 bg-[#10b981] hover:bg-teal-700 text-[#ffffff] text-sm font-bold rounded-xl shadow-sm disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Save Capacity Settings"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
