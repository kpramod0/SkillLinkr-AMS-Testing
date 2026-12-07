"use client";

import React, { useState, useEffect } from "react";
import { 
  Users, Search, Plus, Filter, CheckCircle2, XCircle, 
  RefreshCw, Building2, Mail, Briefcase, Award, AlertCircle, X, Check,
  Upload, Download, Eye, Loader2, FileSpreadsheet
} from "lucide-react";

interface EvaluatorItem {
  id: string;
  evaluatorId: string;
  name: string;
  email: string;
  institutionName: string;
  department: string | null;
  designation: string | null;
  category: string;
  expertise: string[];
  status: "ACTIVE" | "INACTIVE";
  globalStatus: string;
  hasAuthAccount: boolean;
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  assignmentCount: number;
  createdAt: string;
}

interface EvaluatorsManagerProps {
  institutionId: string;
  isSuperAdmin: boolean;
  userEmail?: string;
}

export function EvaluatorsManager({ institutionId, isSuperAdmin, userEmail = "admin@kiit.ac.in" }: EvaluatorsManagerProps) {
  const [evaluators, setEvaluators] = useState<EvaluatorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Form state
    // Input Mode: manual vs bulk (matching students-faculty manager)
  const [inputMode, setInputMode] = useState<"manual" | "bulk">("manual");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [committing, setCommitting] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setFile(e.target.files[0]);
      setPreview(null);
      setMessage(null);
    }
  };

  const downloadTemplate = () => {
    window.location.href = "/api/ams/evaluators/import";
  };

  const handlePreviewBulk = async () => {
    if (!file) {
      setMessage({ text: "Please select a CSV or XLSX file to preview.", type: "error" });
      return;
    }
    setBulkLoading(true);
    setMessage(null);
    try {
      const formDataUpload = new FormData();
      formDataUpload.append("institutionId", institutionId);
      formDataUpload.append("preview", "true");
      formDataUpload.append("file", file);

      const res = await fetch("/api/ams/evaluators/import", {
        method: "POST",
        body: formDataUpload,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview validation failed");
      setPreview(data);
      if (data.error_count === 0) {
        setMessage({ 
          text: `Validation passed! ${data.valid_count} valid evaluator record(s) ready to commit.`, 
          type: "success" 
        });
      } else {
        setMessage({ 
          text: `Validation completed with ${data.error_count} error(s). Review errors below before committing.`, 
          type: "error" 
        });
      }
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to validate file", type: "error" });
    } finally {
      setBulkLoading(false);
    }
  };

  const handleCommitBulk = async () => {
    if (!file) {
      setMessage({ text: "Please select a CSV or XLSX file to commit.", type: "error" });
      return;
    }
    setCommitting(true);
    setMessage(null);
    try {
      const formDataUpload = new FormData();
      formDataUpload.append("institutionId", institutionId);
      formDataUpload.append("preview", "false");
      formDataUpload.append("file", file);

      const res = await fetch("/api/ams/evaluators/import", {
        method: "POST",
        body: formDataUpload,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Commit failed");

      setMessage({
        text: `Successfully processed ${data.total_processed} evaluator(s). Inserted: ${data.inserted || 0}, Updated: ${data.updated || 0}.`,
        type: "success"
      });
      setPreview(null);
      setFile(null);
      await fetchEvaluators();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to commit import", type: "error" });
    } finally {
      setCommitting(false);
    }
  };

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    institutionName: "",
    department: "",
    designation: "",
    category: "EXTERNAL_EXAMINER",
    expertise: ""
  });

  const fetchEvaluators = async () => {
    setLoading(true);
    try {
      let url = `/api/ams/evaluators?institutionId=${institutionId}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;
      if (categoryFilter !== "ALL") url += `&category=${categoryFilter}`;
      if (statusFilter !== "ALL") url += `&status=${statusFilter}`;

      const res = await fetch(url, {
        headers: { "x-user-email": userEmail },
        credentials: "include"
      });
      const data = await res.json();
      if (res.ok) {
        setEvaluators(data.evaluators || []);
      } else {
        setMessage({ text: data.error || "Failed to load evaluators", type: "error" });
      }
    } catch (err: any) {
      setMessage({ text: "Network error loading evaluators", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvaluators();
  }, [institutionId, categoryFilter, statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchEvaluators();
  };

  const handleAddEvaluator = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    try {
      const expertiseArr = formData.expertise
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch("/api/ams/evaluators", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-email": userEmail
        },
        credentials: "include",
        body: JSON.stringify({
          institutionId,
          name: formData.name,
          email: formData.email,
          institutionName: formData.institutionName,
          department: formData.department,
          designation: formData.designation,
          category: formData.category,
          expertise: expertiseArr
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create evaluator");
      }

      setMessage({ text: `Evaluator '${formData.name}' successfully added to directory.`, type: "success" });
      setShowAddModal(false);
      setFormData({
        name: "",
        email: "",
        institutionName: "",
        department: "",
        designation: "",
        category: "EXTERNAL_EXAMINER",
        expertise: ""
      });
      fetchEvaluators();
    } catch (err: any) {
      setMessage({ text: err.message, type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (item: EvaluatorItem) => {
    const newStatus = item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      const res = await fetch(`/api/ams/evaluators/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId,
          status: newStatus
        })
      });
      if (res.ok) {
        fetchEvaluators();
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner - Clean White AMS Theme */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-sm shrink-0 mt-0.5">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">
              Evaluators Directory
            </h2>
            <p className="text-sm text-[#6b6b80] mt-1">
              Maintain authorized internal, external, academic, and industry examiners for evaluation governance.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            id="btn-add-evaluator"
            onClick={() => {
              setMessage(null);
              setShowAddModal(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-semibold rounded-xl shadow-sm hover:shadow transition shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Evaluator (Modal)</span>
          </button>
        </div>
      </div>

      {/* Mode Switcher matching students-faculty tab */}
      <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-xl border border-slate-200/80 w-fit">
        <button
          type="button"
          onClick={() => setInputMode("manual")}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
            inputMode === "manual"
              ? "bg-white text-slate-800 shadow-sm border border-slate-200/60"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Add Manually (One by One)
        </button>
        <button
          type="button"
          onClick={() => setInputMode("bulk")}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
            inputMode === "bulk"
              ? "bg-white text-slate-800 shadow-sm border border-slate-200/60"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          Bulk File Import (CSV / XLSX)
        </button>
      </div>

      {/* BULK FILE IMPORT CARD */}
      {inputMode === "bulk" && (
        <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="font-bold text-[#1a1a2e] text-base">Bulk Import Evaluators</h3>
              <p className="text-xs text-slate-500 mt-1">
                Upload a CSV or XLSX file containing required columns:{" "}
                <strong className="text-slate-700">Full Name, Email, Institution / Organization, Department, Designation, Category, Expertise</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={downloadTemplate}
              className="px-4 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors flex items-center gap-2 shrink-0"
            >
              <Download className="w-4 h-4" /> Download Template
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            <label className="flex-1 cursor-pointer w-full">
              <div className="flex items-center justify-center w-full px-4 py-6 border-2 border-dashed border-slate-300 rounded-xl hover:bg-slate-100 transition-colors bg-white">
                <div className="flex flex-col items-center gap-2">
                  <Upload className="w-6 h-6 text-slate-400" />
                  <span className="text-sm font-medium text-slate-600">
                    {file ? file.name : "Choose CSV or XLSX File"}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Supports .csv and Excel (.xlsx) files up to 5MB
                  </span>
                </div>
                <input
                  type="file"
                  accept=".csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            </label>

            <div className="flex sm:flex-col gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handlePreviewBulk}
                disabled={bulkLoading || committing || !file}
                className="flex-1 px-6 py-3 bg-white border border-slate-300 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-colors text-sm shadow-sm flex items-center justify-center gap-2"
              >
                {bulkLoading ? <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> : <Eye className="w-4 h-4" />}
                Preview
              </button>
              <button
                type="button"
                onClick={handleCommitBulk}
                disabled={bulkLoading || committing || !file || (preview && preview.valid_count === 0)}
                className="flex-1 px-6 py-3 bg-[#10b981] hover:bg-teal-700 text-white font-semibold rounded-xl disabled:opacity-50 transition-colors text-sm shadow-sm flex items-center justify-center gap-2"
              >
                {committing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Commit
              </button>
            </div>
          </div>

          {preview && (
            <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm text-sm">
              <div className="bg-slate-50 p-4 border-b border-slate-200 flex flex-wrap items-center gap-6">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 font-medium">Valid Rows:</span>
                  <span className="font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    {preview.valid_count}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 font-medium">Errors:</span>
                  <span className="font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                    {preview.error_count}
                  </span>
                </div>
                {preview.valid_count > 0 && (
                  <span className="text-xs text-slate-500">
                    Ready to commit {preview.valid_count} evaluator(s) into your institution directory.
                  </span>
                )}
              </div>

              {preview.errors?.length > 0 && (
                <div className="p-4 border-b border-slate-200 bg-rose-50/50">
                  <p className="font-bold text-red-700 mb-2 text-xs uppercase tracking-wider">Validation Errors</p>
                  <ul className="text-xs text-red-600 space-y-1">
                    {preview.errors.slice(0, 10).map((e: any, i: number) => (
                      <li key={i} className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                        Row {e.row} ({e.email}): {e.error}
                      </li>
                    ))}
                    {preview.errors.length > 10 && (
                      <li className="text-xs text-red-400 italic mt-2">
                        ...and {preview.errors.length - 10} more error(s)
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {preview.valid_rows?.length > 0 && (
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 font-semibold sticky top-0 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2">Row</th>
                        <th className="px-4 py-2">Name</th>
                        <th className="px-4 py-2">Email</th>
                        <th className="px-4 py-2">Institution</th>
                        <th className="px-4 py-2">Category</th>
                        <th className="px-4 py-2">Expertise</th>
                        <th className="px-4 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.valid_rows.slice(0, 25).map((row: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-50/80">
                          <td className="px-4 py-2 text-slate-400">#{row.row}</td>
                          <td className="px-4 py-2 font-semibold text-slate-800">{row.name}</td>
                          <td className="px-4 py-2 font-mono text-slate-600">{row.email}</td>
                          <td className="px-4 py-2 text-slate-600">{row.institutionName}</td>
                          <td className="px-4 py-2">
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium text-[10px] border border-indigo-100">
                              {row.category}
                            </span>
                          </td>
                          <td className="px-4 py-2 text-slate-500">
                            {row.expertise?.join(", ") || "-"}
                          </td>
                          <td className="px-4 py-2">
                            {row.isExisting ? (
                              <span className="text-[10px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                Will Update Existing
                              </span>
                            ) : (
                              <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                New Evaluator
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {preview.valid_rows.length > 25 && (
                    <div className="p-2 text-center text-xs text-slate-400 bg-slate-50 border-t border-slate-200">
                      Showing first 25 of {preview.valid_rows.length} valid rows
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Messages */}
      {message && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center gap-2.5 border shadow-sm ${
            message.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {message.type === "error" ? (
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
          ) : (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600" />
          )}
          <span className="font-medium">{message.text}</span>
        </div>
      )}

      {/* Filters Bar - Clean White Theme */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <form onSubmit={handleSearchSubmit} className="flex-1 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, department, or affiliation..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 rounded-lg transition"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
          >
            <option value="ALL">All Categories</option>
            <option value="INTERNAL_EXAMINER">Internal Examiner</option>
            <option value="EXTERNAL_EXAMINER">External Examiner</option>
            <option value="EXTERNAL_ACADEMIC">External Academic</option>
            <option value="INDUSTRY_EXPERT">Industry Expert</option>
            <option value="PANEL_MEMBER">Panel Member</option>
            <option value="MODERATOR">Moderator</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>

          <button
            onClick={fetchEvaluators}
            title="Refresh Directory"
            className="p-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-lg transition"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Directory Content - Responsive with Zero Horizontal Scroll */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-slate-500">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
            <span className="text-xs font-medium">Loading evaluators directory...</span>
          </div>
        ) : evaluators.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto mb-3 text-slate-400">
              <Users className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">No evaluators found</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Click &quot;Add Evaluator&quot; above to register external examiners, panel members, or industry experts.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table (lg and larger screens) */}
            <div className="hidden lg:block w-full">
              <table className="w-full text-left text-xs table-fixed">
                <thead className="bg-slate-50/90 text-slate-600 uppercase tracking-wider font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 w-[26%]">Evaluator</th>
                    <th className="py-3 px-4 w-[28%]">Affiliation & Department</th>
                    <th className="py-3 px-4 w-[18%]">Category</th>
                    <th className="py-3 px-4 w-[14%]">Portal Status</th>
                    <th className="py-3 px-4 w-[8%] text-center">Appts</th>
                    <th className="py-3 px-4 w-[12%] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {evaluators.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-slate-900 truncate" title={item.name}>
                          {item.name}
                        </div>
                        <div className="text-slate-500 text-[11px] truncate mt-0.5" title={item.email}>
                          {item.email}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="text-slate-800 font-medium truncate" title={item.institutionName}>
                          {item.institutionName}
                        </div>
                        <div className="text-slate-500 text-[11px] truncate mt-0.5" title={[item.designation, item.department].filter(Boolean).join(" • ")}>
                          {[item.designation, item.department].filter(Boolean).join(" • ") || "—"}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 font-semibold text-[11px]">
                          {item.category.replace(/_/g, " ")}
                        </span>
                        {item.expertise && item.expertise.length > 0 && (
                          <div className="text-[10px] text-slate-400 truncate mt-1" title={item.expertise.join(", ")}>
                            {item.expertise.join(", ")}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              item.status === "ACTIVE" ? "bg-emerald-500" : "bg-slate-300"
                            }`}
                          />
                          <span className="font-semibold text-slate-800 text-[11px]">{item.status}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {item.hasAuthAccount ? "Auth linked" : "Assignment ready"}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top text-center">
                        <span className="inline-block px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md font-semibold text-xs">
                          {item.assignmentCount}
                        </span>
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        <button
                          onClick={() => handleToggleStatus(item)}
                          className={`text-xs px-2.5 py-1 rounded-lg border font-medium transition ${
                            item.status === "ACTIVE"
                              ? "border-rose-200 text-rose-600 hover:bg-rose-50"
                              : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                          }`}
                        >
                          {item.status === "ACTIVE" ? "Deactivate" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Card View (screens < 1024px) */}
            <div className="block lg:hidden divide-y divide-slate-100">
              {evaluators.map((item) => (
                <div key={item.id} className="p-4 space-y-3 hover:bg-slate-50/50 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{item.name}</div>
                      <div className="text-slate-500 text-xs mt-0.5">{item.email}</div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        item.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>

                  <div className="bg-slate-50/80 rounded-lg p-2.5 border border-slate-100 space-y-1 text-xs">
                    <div className="font-medium text-slate-800">{item.institutionName}</div>
                    <div className="text-slate-500 text-[11px]">
                      {[item.designation, item.department].filter(Boolean).join(" • ")}
                    </div>
                    <div className="pt-1 flex items-center justify-between">
                      <span className="inline-block px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-semibold">
                        {item.category.replace(/_/g, " ")}
                      </span>
                      <span className="text-[11px] text-slate-500 font-medium">
                        {item.assignmentCount} {item.assignmentCount === 1 ? "appointment" : "appointments"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end pt-1">
                    <button
                      onClick={() => handleToggleStatus(item)}
                      className={`text-xs px-3 py-1 rounded-lg border font-medium transition ${
                        item.status === "ACTIVE"
                          ? "border-rose-200 text-rose-600 hover:bg-rose-50"
                          : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      }`}
                    >
                      {item.status === "ACTIVE" ? "Deactivate" : "Activate"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Add Evaluator Modal - Clean White Theme */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl text-slate-800">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-600" />
                <span>Add Evaluator to Directory</span>
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddEvaluator} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Dr. Ramesh Sharma"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Official / Personal Email *</label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="name@university.ac.in or expert@org.com"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Email will be normalized case-insensitively. No Main SkillLinkr domain restriction.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Current Institution / Org *</label>
                  <input
                    type="text"
                    required
                    value={formData.institutionName}
                    onChange={(e) => setFormData({ ...formData, institutionName: e.target.value })}
                    placeholder="e.g. NIT Trichy"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Department</label>
                  <input
                    type="text"
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    placeholder="e.g. Computer Science"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Designation</label>
                  <input
                    type="text"
                    value={formData.designation}
                    onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                    placeholder="e.g. Associate Professor"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Evaluator Category *</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  >
                    <option value="INTERNAL_EXAMINER">Internal Examiner</option>
                    <option value="EXTERNAL_EXAMINER">External Examiner</option>
                    <option value="EXTERNAL_ACADEMIC">External Academic</option>
                    <option value="INDUSTRY_EXPERT">Industry Expert</option>
                    <option value="PANEL_MEMBER">Panel Member</option>
                    <option value="MODERATOR">Moderator</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Expertise / Keywords (comma-separated)</label>
                <input
                  type="text"
                  value={formData.expertise}
                  onChange={(e) => setFormData({ ...formData, expertise: e.target.value })}
                  placeholder="e.g. Distributed Systems, Machine Learning, Cloud"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl shadow-sm transition disabled:opacity-50"
                >
                  {submitting ? "Adding..." : "Add to Directory"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
