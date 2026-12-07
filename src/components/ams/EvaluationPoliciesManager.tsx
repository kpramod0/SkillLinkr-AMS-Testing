"use client";

import React, { useState, useEffect } from "react";
import { 
  Award, Plus, CheckCircle2, Lock, AlertCircle, RefreshCw, 
  Layers, ChevronDown, ChevronRight, BookOpen, Sliders, X, Check, Trash2
} from "lucide-react";

interface ComponentItem {
  id?: string;
  name: string;
  componentType: "SUPERVISOR" | "INTERNAL_EXAMINER" | "EXTERNAL_EXAMINER" | "PANEL" | "INDUSTRY" | "CUSTOM";
  maximumContribution: number;
  scoringScope: "GROUP" | "INDIVIDUAL" | "HYBRID";
  aggregationMethod?: string;
  required?: boolean;
}

interface PolicyVersionItem {
  id: string;
  version_number: number;
  maximum_marks: number;
  status: "DRAFT" | "ACTIVE" | "LOCKED" | "ARCHIVED";
  component_rounding_mode: string;
  final_rounding_mode: string;
  display_decimal_places: number;
  effective_from: string | null;
  evaluation_policy_components: Array<{
    id: string;
    name: string;
    component_type: string;
    maximum_contribution: number;
    scoring_scope: string;
    required: boolean;
    display_order: number;
  }>;
}

interface PolicyItem {
  id: string;
  name: string;
  description: string | null;
  academic_cycles: { id: string; name: string; code: string };
  evaluation_policy_versions: PolicyVersionItem[];
}

interface EvaluationPoliciesManagerProps {
  institutionId: string;
  isSuperAdmin: boolean;
  userEmail?: string;
}

export function EvaluationPoliciesManager({ institutionId, isSuperAdmin, userEmail }: EvaluationPoliciesManagerProps) {
  const effectiveEmail = (
    userEmail ||
    (typeof window !== "undefined"
      ? localStorage.getItem("auth_email") || localStorage.getItem("user_email") || "admin@kiit.ac.in"
      : "admin@kiit.ac.in")
  ).toLowerCase().trim();
  const [policies, setPolicies] = useState<PolicyItem[]>([]);
  const [cycles, setCycles] = useState<any[]>([]);
  const [schemes, setSchemes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedPolicyId, setExpandedPolicyId] = useState<string | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Form State
  const [formPolicyName, setFormPolicyName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formCycleId, setFormCycleId] = useState("");
  const [formMaxMarks, setFormMaxMarks] = useState<number>(100);
  const [formCompRounding, setFormCompRounding] = useState("HALF_UP");
  const [formFinalRounding, setFormFinalRounding] = useState("HALF_UP");
  const [formDecimals, setFormDecimals] = useState<number>(2);

  const [componentsList, setComponentsList] = useState<ComponentItem[]>([
    { name: "Supervisor Continuous Assessment", componentType: "SUPERVISOR", maximumContribution: 30, scoringScope: "GROUP", required: true },
    { name: "External Examiner Viva & Report", componentType: "EXTERNAL_EXAMINER", maximumContribution: 70, scoringScope: "HYBRID", required: true }
  ]);

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      const [polRes, cycRes, schRes] = await Promise.all([
        fetch(`/api/ams/policies?institutionId=${institutionId || "univ-kiit-001"}`, { credentials: "include", headers: { "x-user-email": effectiveEmail } }),
        fetch(`/api/ams/cycles`, { credentials: "include", headers: { "x-user-email": effectiveEmail } }),
        fetch(`/api/ams/schemes?status=published`, { credentials: "include", headers: { "x-user-email": effectiveEmail } })
      ]);

      const polData = await polRes.json().catch(() => ({}));
      const cycData = await cycRes.json().catch(() => ({}));
      const schData = await schRes.json().catch(() => ({}));

      if (polRes.ok) {
        setPolicies(polData.policies || []);
      } else {
        setMessage({ text: polData.error || "Failed to load policies", type: "error" });
      }
      setCycles(cycData.cycles || []);
      setSchemes(schData.schemes || []);

      if (polData.policies?.length > 0 && !expandedPolicyId) {
        setExpandedPolicyId(polData.policies[0].id);
      }
      if (cycData.cycles?.length > 0 && !formCycleId) {
        setFormCycleId(cycData.cycles[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, [institutionId]);

  const addComponentRow = () => {
    setComponentsList([
      ...componentsList,
      { name: "Internal Examiner Review", componentType: "INTERNAL_EXAMINER", maximumContribution: 20, scoringScope: "GROUP", required: true }
    ]);
  };

  const removeComponentRow = (index: number) => {
    if (componentsList.length <= 1) return;
    setComponentsList(componentsList.filter((_, i) => i !== index));
  };

  const updateComponentRow = (index: number, field: keyof ComponentItem, val: any) => {
    const updated = [...componentsList];
    (updated[index] as any)[field] = val;
    setComponentsList(updated);
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    try {
      const selectedCycleId = formCycleId || (cycles.length > 0 ? cycles[0].id : "0211f3f5-914a-4373-b363-c50b58acbc0c");
      const res = await fetch("/api/ams/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-email": effectiveEmail },
        credentials: "include",
        body: JSON.stringify({
          institutionId,
          cycleId: selectedCycleId,
          name: formPolicyName,
          description: formDescription,
          maximumMarks: Number(formMaxMarks),
          componentRoundingMode: formCompRounding,
          finalRoundingMode: formFinalRounding,
          displayDecimalPlaces: Number(formDecimals),
          components: componentsList
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create policy");

      setMessage({ text: `Evaluation policy '${formPolicyName}' created successfully.`, type: "success" });
      setShowAddModal(false);
      setFormPolicyName("");
      setFormDescription("");
      fetchInitialData();
    } catch (err: any) {
      setMessage({ text: err.message, type: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateVersion = async (versionId: string) => {
    setMessage(null);
    try {
      const res = await fetch(`/api/ams/policies/versions/${versionId}/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-email": effectiveEmail },
        credentials: "include",
        body: JSON.stringify({ institutionId: institutionId || "univ-kiit-001" })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to activate policy version");

      setMessage({ text: `Policy Version activated successfully.`, type: "success" });
      fetchInitialData();
    } catch (err: any) {
      setMessage({ text: err.message, type: "error" });
    }
  };

  const handleLockVersion = async (versionId: string) => {
    setMessage(null);
    try {
      const res = await fetch(`/api/ams/policies/versions/${versionId}/lock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-email": effectiveEmail },
        credentials: "include",
        body: JSON.stringify({ institutionId: institutionId || "univ-kiit-001" })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to lock policy version");

      setMessage({ text: `Policy Version locked. Regulations are now immutable.`, type: "success" });
      fetchInitialData();
    } catch (err: any) {
      setMessage({ text: err.message, type: "error" });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner - Clean White AMS Theme */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-sm shrink-0 mt-0.5">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">
              Evaluation Policies & Components
            </h2>
            <p className="text-sm text-[#6b6b80] mt-1">
              Define multi-component institutional mark splits, arbitrary maximum marks, scopes, and versioned rules.
            </p>
          </div>
        </div>

        <button
          id="btn-create-policy"
          onClick={() => {
            setMessage(null);
            setShowAddModal(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-semibold rounded-xl shadow-sm hover:shadow transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Evaluation Policy</span>
        </button>
      </div>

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

      {/* Policies List - Responsive Clean White */}
      {loading ? (
        <div className="py-12 text-center text-slate-500 bg-white border border-slate-200 rounded-xl shadow-sm">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
          <span className="text-xs font-medium">Loading evaluation policies...</span>
        </div>
      ) : policies.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm">
          <Award className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-800">No Evaluation Policies Found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Create an Evaluation Policy to configure components (Supervisor, External Examiner, Viva, Panel) and total mark distributions.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {policies.map((policy) => {
            const isExpanded = expandedPolicyId === policy.id;
            return (
              <div
                key={policy.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm hover:border-slate-300 transition"
              >
                {/* Policy Accordion Bar */}
                <div
                  onClick={() => setExpandedPolicyId(isExpanded ? null : policy.id)}
                  className="p-4 sm:p-5 flex items-center justify-between cursor-pointer hover:bg-slate-50/70 transition select-none"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                        <span>{policy.name}</span>
                        {policy.academic_cycles?.name && (
                          <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
                            {policy.academic_cycles.name}
                          </span>
                        )}
                      </h3>
                      {policy.description && (
                        <p className="text-xs text-slate-500 mt-0.5">{policy.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-slate-500 font-medium">
                      {policy.evaluation_policy_versions?.length || 0} {policy.evaluation_policy_versions?.length === 1 ? "Version" : "Versions"}
                    </span>
                  </div>
                </div>

                {/* Versions Details */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 p-4 sm:p-5 space-y-4">
                    {policy.evaluation_policy_versions?.map((ver) => (
                      <div
                        key={ver.id}
                        className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-4"
                      >
                        {/* Version Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-2.5 py-1 rounded-lg">
                              Version v{ver.version_number}
                            </span>
                            <span className="text-xs text-slate-700">
                              Max Marks: <strong className="text-slate-900">{Number(ver.maximum_marks)}</strong>
                            </span>
                            <span className="text-xs text-slate-500">
                              Rounding: {ver.component_rounding_mode}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                                ver.status === "ACTIVE"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : ver.status === "LOCKED"
                                  ? "bg-purple-50 text-purple-700 border-purple-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {ver.status}
                            </span>

                            {ver.status === "DRAFT" && (
                              <button
                                onClick={() => handleActivateVersion(ver.id)}
                                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition shadow-sm"
                              >
                                Activate
                              </button>
                            )}

                            {ver.status === "ACTIVE" && (
                              <button
                                onClick={() => handleLockVersion(ver.id)}
                                className="px-3 py-1 bg-white hover:bg-slate-50 text-purple-700 border border-purple-200 text-xs font-medium rounded-lg transition flex items-center gap-1 shadow-sm"
                              >
                                <Lock className="w-3 h-3" />
                                <span>Lock</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Components Table - Fluid & Responsive */}
                        <div className="w-full">
                          <table className="w-full text-left text-xs table-fixed">
                            <thead className="text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-100 font-semibold bg-slate-50/60">
                              <tr>
                                <th className="py-2.5 px-3 w-[35%]">Component Name</th>
                                <th className="py-2.5 px-3 w-[22%]">Type</th>
                                <th className="py-2.5 px-3 w-[18%]">Max Marks</th>
                                <th className="py-2.5 px-3 w-[15%]">Scope</th>
                                <th className="py-2.5 px-3 w-[10%] text-right">Required</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {ver.evaluation_policy_components?.map((comp) => (
                                <tr key={comp.id} className="hover:bg-slate-50/50">
                                  <td className="py-2.5 px-3 font-semibold text-slate-800 truncate" title={comp.name}>
                                    {comp.name}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-mono font-medium">
                                      {comp.component_type}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 font-bold text-indigo-600">
                                    {Number(comp.maximum_contribution)} marks
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-600 font-medium">
                                    {comp.scoring_scope}
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    {comp.required ? (
                                      <span className="text-emerald-700 font-semibold text-[10px]">Yes</span>
                                    ) : (
                                      <span className="text-slate-400 text-[10px]">Optional</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Policy Modal - Clean White Theme */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto text-slate-800">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-600" />
                <span>Create Evaluation Policy</span>
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePolicy} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Policy Name *</label>
                  <input
                    type="text"
                    required
                    value={formPolicyName}
                    onChange={(e) => setFormPolicyName(e.target.value)}
                    placeholder="e.g. B.Tech Major Project Policy 2026"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Academic Cycle *</label>
                  <select
                    required
                    value={formCycleId}
                    onChange={(e) => setFormCycleId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  >
                    <option value="">-- Select Academic Cycle --</option>
                    {cycles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.code ? `(${c.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Description / Regulation Reference</label>
                <input
                  type="text"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="e.g. Regulation 2026 split: 30 Continuous + 70 External Examination"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
              </div>

              {/* Marks & Rounding Configuration */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Maximum Marks *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={formMaxMarks}
                    onChange={(e) => setFormMaxMarks(Number(e.target.value))}
                    className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900 font-bold text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">Arbitrary: 100, 200, etc.</span>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Rounding Rule</label>
                  <select
                    value={formCompRounding}
                    onChange={(e) => setFormCompRounding(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="HALF_UP">HALF_UP (Standard)</option>
                    <option value="CEIL">CEIL (Always up)</option>
                    <option value="FLOOR">FLOOR (Truncate)</option>
                    <option value="NONE">NONE (Exact decimals)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Decimal Places</label>
                  <select
                    value={formDecimals}
                    onChange={(e) => setFormDecimals(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value={0}>0 (Integer Marks)</option>
                    <option value={2}>2 Decimals</option>
                    <option value={4}>4 Decimals</option>
                  </select>
                </div>
              </div>

              {/* Marks Normalization Live Summary */}
              {(() => {
                const totalWeight = componentsList.reduce((acc, c) => acc + (Number(c.maximumContribution) || 0), 0);
                const isBalanced = totalWeight === Number(formMaxMarks);
                return (
                  <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                    isBalanced ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-amber-50 border-amber-200 text-amber-800"
                  }`}>
                    <div>
                      <span className="font-bold">Normalization Weight:</span> {totalWeight} / {formMaxMarks} marks
                      <p className="text-[11px] mt-0.5 opacity-90">
                        {isBalanced 
                          ? "✓ 100% Normalized: Component weights match maximum marks." 
                          : `⚙ Proportional Normalization Active: Scores will scale to ${formMaxMarks} maximum marks.`}
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold self-start sm:self-auto ${
                      isBalanced ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                    }`}>
                      {isBalanced ? "Direct 1:1" : "Auto Normalization"}
                    </span>
                  </div>
                );
              })()}

              {/* Components List */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 uppercase tracking-wider text-[11px]">
                    Evaluation Components Breakdown
                  </span>
                  <button
                    type="button"
                    onClick={addComponentRow}
                    className="text-xs text-indigo-600 hover:text-indigo-700 font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Component</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {componentsList.map((comp, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] text-slate-500 font-semibold mb-0.5">Component Name</label>
                        <input
                          type="text"
                          required
                          value={comp.name}
                          onChange={(e) => updateComponentRow(idx, "name", e.target.value)}
                          placeholder="e.g. External Viva"
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] text-slate-500 font-semibold mb-0.5">Type</label>
                        <select
                          value={comp.componentType}
                          onChange={(e) => updateComponentRow(idx, "componentType", e.target.value)}
                          className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        >
                          <option value="SUPERVISOR">SUPERVISOR</option>
                          <option value="INTERNAL_EXAMINER">INTERNAL_EXAMINER</option>
                          <option value="EXTERNAL_EXAMINER">EXTERNAL_EXAMINER</option>
                          <option value="PANEL">PANEL</option>
                          <option value="INDUSTRY">INDUSTRY</option>
                          <option value="CUSTOM">CUSTOM</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-slate-500 font-semibold mb-0.5">Weight</label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={comp.maximumContribution}
                          onChange={(e) => updateComponentRow(idx, "maximumContribution", Number(e.target.value))}
                          className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded text-indigo-700 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-slate-500 font-semibold mb-0.5">Scope</label>
                        <select
                          value={comp.scoringScope}
                          onChange={(e) => updateComponentRow(idx, "scoringScope", e.target.value)}
                          className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        >
                          <option value="GROUP">GROUP</option>
                          <option value="INDIVIDUAL">INDIVIDUAL</option>
                          <option value="HYBRID">HYBRID</option>
                        </select>
                      </div>
                      <div className="sm:col-span-1 text-right sm:text-center pt-1 sm:pt-3">
                        <button
                          type="button"
                          onClick={() => removeComponentRow(idx)}
                          className="text-slate-400 hover:text-rose-600 text-sm p-1 rounded hover:bg-slate-200/60 transition"
                          title="Remove component"
                        >
                          <Trash2 className="w-4 h-4 mx-auto" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-xs transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-xs shadow-sm transition disabled:opacity-50"
                >
                  {submitting ? "Creating..." : "Save Evaluation Policy"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
