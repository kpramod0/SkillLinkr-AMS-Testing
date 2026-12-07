"use client";

import React, { useState, useEffect, useMemo } from "react";
import { 
  Plus, 
  Trash2, 
  GripVertical, 
  CheckCircle, 
  Clock, 
  AlertCircle, 
  UserCheck, 
  Award, 
  Users, 
  Copy, 
  ShieldCheck, 
  Scale, 
  Check, 
  Info 
} from "lucide-react";

interface CriterionFormItem {
  id: string;
  name: string;
  max_marks: string;
  applicable_to: "both" | "supervisor" | "evaluator";
  allow_supervisor: boolean;
  allow_evaluator: boolean;
}

export function AmsEvaluationSchemesManager() {
  const [cycles, setCycles] = useState<any[]>([]);
  const [schemes, setSchemes] = useState<any[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState("");
  const [loading, setLoading] = useState(true);

  const [isCreating, setIsCreating] = useState(false);
  const [targetVersion, setTargetVersion] = useState(1);
  const [newSchemeName, setNewSchemeName] = useState("");
  const [criteria, setCriteria] = useState<CriterionFormItem[]>([
    { 
      id: Date.now().toString(), 
      name: "", 
      max_marks: "", 
      applicable_to: "both",
      allow_supervisor: true,
      allow_evaluator: true 
    }
  ]);
  const [saving, setSaving] = useState(false);
  
  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [cycRes, schRes] = await Promise.all([
        fetch("/api/ams/cycles", { credentials: "include", headers: { "x-user-email": "admin@kiit.ac.in" } }),
        fetch("/api/ams/schemes", { credentials: "include", headers: { "x-user-email": "admin@kiit.ac.in" } })
      ]);
      const cycData = await cycRes.json();
      const schData = await schRes.json();
      
      setCycles(cycData.cycles || []);
      setSchemes(schData.schemes || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const availableCycleList = useMemo(() => {
    const map = new Map<string, any>();
    (cycles || []).forEach(c => {
      if (c?.id) map.set(c.id, c);
    });
    (schemes || []).forEach(s => {
      if (s?.cycle_id && !map.has(s.cycle_id)) {
        map.set(s.cycle_id, {
          id: s.cycle_id,
          name: s.cycle_name || s.academic_cycles?.name || "Academic Cycle"
        });
      }
    });
    return Array.from(map.values());
  }, [cycles, schemes]);

  const currentCycleSchemes = useMemo(() => {
    const selectedCycle = availableCycleList.find(c => c.id === selectedCycleId);
    const selectedCycleName = selectedCycle?.name?.toLowerCase().trim();

    return (selectedCycleId === "ALL" 
      ? schemes 
      : schemes.filter(s => {
          if (s.cycle_id === selectedCycleId) return true;
          if (s.academic_cycles?.id === selectedCycleId) return true;
          if (Array.isArray(s.cycle_ids) && s.cycle_ids.includes(selectedCycleId)) return true;
          const sName = (s.cycle_name || s.academic_cycles?.name || "").toLowerCase().trim();
          if (selectedCycleName && sName && (
            selectedCycleName === sName || 
            selectedCycleName.includes(sName) || 
            sName.includes(selectedCycleName)
          )) {
            return true;
          }
          if (Array.isArray(s.cycle_names) && selectedCycleName && s.cycle_names.some((cn: string) => cn.toLowerCase().includes(selectedCycleName) || selectedCycleName.includes(cn.toLowerCase()))) {
            return true;
          }
          if ((selectedCycleName?.includes("mini") || selectedCycleId?.toLowerCase()?.includes("mini")) && 
              (s.name?.toLowerCase().includes("ams") || s.name?.toLowerCase().includes("mini") || s.name?.toLowerCase().includes("final testing"))) {
            return true;
          }
          return false;
        })
    ).sort((a, b) => (Number(b.version) || 1) - (Number(a.version) || 1));
  }, [schemes, selectedCycleId, availableCycleList]);

  const handleStartCreateVersion = () => {
    if (currentCycleSchemes.length > 0) {
      const latest = currentCycleSchemes[0];
      const existingCriteria: any[] = latest.academic_evaluation_criteria || [];
      const nextVer = (Number(latest.version) || 1) + 1;
      setTargetVersion(nextVer);
      
      const baseName = latest.name.replace(/\s*\(v\d+\)$/i, '').trim();
      setNewSchemeName(`${baseName} (v${nextVer})`);
      if (existingCriteria.length > 0) {
        const sorted = [...existingCriteria].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
        setCriteria(sorted.map(c => {
          const applicable_to: "both" | "supervisor" | "evaluator" = 
            c.applicable_to || 
            (c.allow_supervisor && !c.allow_evaluator ? "supervisor" : 
             !c.allow_supervisor && c.allow_evaluator ? "evaluator" : "both");
          const allow_supervisor = c.allow_supervisor !== undefined 
            ? Boolean(c.allow_supervisor) 
            : (applicable_to === "both" || applicable_to === "supervisor");
          const allow_evaluator = c.allow_evaluator !== undefined 
            ? Boolean(c.allow_evaluator) 
            : (applicable_to === "both" || applicable_to === "evaluator");

          return {
            id: Date.now().toString() + Math.random().toString(36).substring(2, 7),
            name: c.name || "",
            max_marks: c.max_marks ? String(c.max_marks) : "",
            applicable_to,
            allow_supervisor,
            allow_evaluator
          };
        }));
      } else {
        setCriteria([{ 
          id: Date.now().toString(), 
          name: "", 
          max_marks: "", 
          applicable_to: "both",
          allow_supervisor: true,
          allow_evaluator: true 
        }]);
      }
    } else {
      setTargetVersion(1);
      const cycleObj = cycles.find(c => c.id === selectedCycleId);
      setNewSchemeName(cycleObj ? `Evaluation Scheme - ${cycleObj.name}` : "Evaluation Scheme v1");
      setCriteria([{ 
        id: Date.now().toString(), 
        name: "", 
        max_marks: "", 
        applicable_to: "both",
        allow_supervisor: true,
        allow_evaluator: true 
      }]);
    }
    setIsCreating(true);
  };

  const handleAddCriterion = () => {
    setCriteria([
      ...criteria, 
      { 
        id: Date.now().toString(), 
        name: "", 
        max_marks: "", 
        applicable_to: "both",
        allow_supervisor: true,
        allow_evaluator: true 
      }
    ]);
  };

  const handleRemoveCriterion = (id: string) => {
    setCriteria(criteria.filter(c => c.id !== id));
  };

  const handleUpdateCriterion = (id: string, field: "name" | "max_marks", value: string) => {
    setCriteria(criteria.map(c => c.id === id ? { ...c, [field]: value } : c));
  };

  const handleSetRoleAccess = (id: string, mode: "both" | "supervisor" | "evaluator") => {
    setCriteria(criteria.map(c => {
      if (c.id !== id) return c;
      if (mode === "supervisor") {
        return { ...c, applicable_to: "supervisor", allow_supervisor: true, allow_evaluator: false };
      } else if (mode === "evaluator") {
        return { ...c, applicable_to: "evaluator", allow_supervisor: false, allow_evaluator: true };
      } else {
        return { ...c, applicable_to: "both", allow_supervisor: true, allow_evaluator: true };
      }
    }));
  };

  const handleToggleRoleCheckbox = (id: string, role: "supervisor" | "evaluator") => {
    setCriteria(criteria.map(c => {
      if (c.id !== id) return c;
      let newSup = c.allow_supervisor;
      let newEval = c.allow_evaluator;

      if (role === "supervisor") {
        newSup = !newSup;
      } else {
        newEval = !newEval;
      }

      // Prevent unchecking both (at least one role must be allowed)
      if (!newSup && !newEval) {
        if (role === "supervisor") newEval = true;
        else newSup = true;
      }

      const applicable_to: "both" | "supervisor" | "evaluator" = 
        newSup && newEval ? "both" : newSup ? "supervisor" : "evaluator";

      return {
        ...c,
        allow_supervisor: newSup,
        allow_evaluator: newEval,
        applicable_to
      };
    }));
  };

  // Calculations for Create form
  const computedSupervisorTotal = useMemo(() => {
    return criteria.reduce((sum, c) => {
      if (c.allow_supervisor) {
        return sum + (Number(c.max_marks) || 0);
      }
      return sum;
    }, 0);
  }, [criteria]);

  const computedEvaluatorTotal = useMemo(() => {
    return criteria.reduce((sum, c) => {
      if (c.allow_evaluator) {
        return sum + (Number(c.max_marks) || 0);
      }
      return sum;
    }, 0);
  }, [criteria]);

  const computedSchemeTotal = useMemo(() => {
    return criteria.reduce((sum, c) => sum + (Number(c.max_marks) || 0), 0);
  }, [criteria]);

  const handleCreateScheme = async () => {
    if (!selectedCycleId || !newSchemeName.trim()) return alert("Select cycle and enter scheme name");
    if (criteria.length === 0) return alert("Add at least one criterion");
    if (criteria.some(c => !c.name.trim() || !c.max_marks || Number(c.max_marks) <= 0)) {
      return alert("All criteria must have a name and max marks > 0");
    }
    if (criteria.some(c => !c.allow_supervisor && !c.allow_evaluator)) {
      return alert("Each criterion must be assigned to at least one role (Supervisor or Evaluator)");
    }

    setSaving(true);
    try {
      const payload = {
        action: "create",
        cycle_id: selectedCycleId,
        name: newSchemeName.trim(),
        version: targetVersion,
        criteria: criteria.map((c, idx) => ({
          name: c.name.trim(),
          max_marks: Number(c.max_marks),
          display_order: idx + 1,
          applicable_to: c.applicable_to,
          allow_supervisor: c.allow_supervisor,
          allow_evaluator: c.allow_evaluator
        }))
      };

      const res = await fetch("/api/ams/schemes", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "x-user-email": "admin@kiit.ac.in" },
        body: JSON.stringify(payload)
      });
      
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || "Failed to create scheme");
      }

      setIsCreating(false);
      setNewSchemeName("");
      setCriteria([{ 
        id: Date.now().toString(), 
        name: "", 
        max_marks: "", 
        applicable_to: "both",
        allow_supervisor: true,
        allow_evaluator: true 
      }]);
      await fetchData();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const getCriterionRoleInfo = (c: any) => {
    const applicable_to = c.applicable_to || 
      (c.allow_supervisor && !c.allow_evaluator ? "supervisor" : 
       !c.allow_supervisor && c.allow_evaluator ? "evaluator" : "both");
    const isSup = c.allow_supervisor !== undefined ? Boolean(c.allow_supervisor) : (applicable_to === "both" || applicable_to === "supervisor");
    const isEval = c.allow_evaluator !== undefined ? Boolean(c.allow_evaluator) : (applicable_to === "both" || applicable_to === "evaluator");

    if (isSup && isEval) {
      return {
        label: "Both (Supervisor & Evaluator)",
        badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
        icon: Users,
        type: "both"
      };
    } else if (isSup) {
      return {
        label: "Supervisor Only",
        badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
        icon: UserCheck,
        type: "supervisor"
      };
    } else {
      return {
        label: "Evaluator Only",
        badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
        icon: Award,
        type: "evaluator"
      };
    }
  };

  const getSchemeRoleTotals = (scheme: any) => {
    const crits: any[] = scheme.academic_evaluation_criteria || [];
    let supTotal = 0;
    let evalTotal = 0;

    crits.forEach(c => {
      const applicable_to = c.applicable_to || 
        (c.allow_supervisor && !c.allow_evaluator ? "supervisor" : 
         !c.allow_supervisor && c.allow_evaluator ? "evaluator" : "both");
      const isSup = c.allow_supervisor !== undefined ? Boolean(c.allow_supervisor) : (applicable_to === "both" || applicable_to === "supervisor");
      const isEval = c.allow_evaluator !== undefined ? Boolean(c.allow_evaluator) : (applicable_to === "both" || applicable_to === "evaluator");
      const marks = Number(c.max_marks) || 0;

      if (isSup) supTotal += marks;
      if (isEval) evalTotal += marks;
    });

    return { supTotal, evalTotal };
  };

  const handleUpdateSchemeCriterionRole = async (schemeId: string, criterionId: string, newRole: "both" | "supervisor" | "evaluator") => {
    const targetScheme = schemes.find(s => s.id === schemeId);
    if (!targetScheme) return;

    const updatedCriteria = (targetScheme.academic_evaluation_criteria || []).map((c: any) => {
      if (c.id !== criterionId) return c;
      const allow_supervisor = newRole === "both" || newRole === "supervisor";
      const allow_evaluator = newRole === "both" || newRole === "evaluator";
      return {
        ...c,
        applicable_to: newRole,
        allow_supervisor,
        allow_evaluator
      };
    });

    // Optimistically update local UI state immediately
    setSchemes(prev => prev.map(s => s.id === schemeId ? { ...s, academic_evaluation_criteria: updatedCriteria } : s));

    try {
      const res = await fetch("/api/ams/schemes", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json", "x-user-email": "admin@kiit.ac.in" },
        body: JSON.stringify({
          id: schemeId,
          criteria: updatedCriteria
        })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || "Failed to update rubric access");
      }
    } catch (e: any) {
      alert("Error saving role permission: " + e.message);
      fetchData();
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500 font-medium">Loading evaluation schemes...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Evaluation Schemes</h2>
          <p className="text-sm text-[#6b6b80] mt-1">
            Manage formal evaluation schemes and configure rubric access permissions for Supervisors and External Evaluators.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-6">
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">Select Academic Cycle *</label>
          <select
            className="w-full sm:w-96 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-slate-50 text-slate-800 font-medium"
            value={selectedCycleId}
            onChange={(e) => setSelectedCycleId(e.target.value)}
          >
            <option value="">-- Select Cycle --</option>
            <option value="ALL">All Academic Cycles (Overview)</option>
            {availableCycleList.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {selectedCycleId && !isCreating && (
          <div className="space-y-6">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-lg text-slate-800">
                  {selectedCycleId === "ALL" ? "All Evaluation Schemes" : "Scheme History"}
                </h3>
                {selectedCycleId === "ALL" && (
                  <p className="text-xs text-slate-500">Viewing schemes across all academic cycles.</p>
                )}
              </div>
              {selectedCycleId !== "ALL" && (
                <button 
                  onClick={handleStartCreateVersion}
                  className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors shadow-sm active:scale-95"
                >
                  <Plus className="h-4 w-4" /> Create New Version
                </button>
              )}
            </div>

            {currentCycleSchemes.length === 0 ? (
              <div className="text-center py-12 bg-slate-50 rounded-xl border border-slate-100">
                <p className="text-slate-500">No evaluation schemes defined for this cycle yet.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {currentCycleSchemes.map((scheme, idx) => {
                  const { supTotal, evalTotal } = getSchemeRoleTotals(scheme);
                  return (
                    <div key={scheme.id} className="border border-slate-200 rounded-xl overflow-hidden shadow-sm hover:shadow transition-shadow">
                      <div className="bg-slate-50 p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-3 flex-wrap">
                            <h4 className="font-bold text-slate-800 text-base">{scheme.name}</h4>
                            <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                              v{scheme.version}
                            </span>
                            <span className="bg-slate-100 text-slate-600 text-xs font-medium px-2 py-0.5 rounded border border-slate-200">
                              Cycle: {cycles.find(c => c.id === scheme.cycle_id)?.name || scheme.cycle_id}
                            </span>
                            {idx === 0 && (
                              <span className="bg-emerald-100 text-emerald-700 text-xs font-bold px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1">
                                <CheckCircle className="h-3 w-3" /> Current
                              </span>
                            )}
                          </div>

                          {/* Role Access Distribution Badges */}
                          <div className="flex items-center gap-2 sm:gap-3 mt-2 flex-wrap text-xs">
                            <span className="text-slate-500">Role Access Allocation:</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                              Supervisor: <strong className="font-bold">{supTotal} marks</strong>
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                              <Award className="w-3.5 h-3.5 text-purple-600" />
                              Evaluators: <strong className="font-bold">{evalTotal} marks</strong>
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                              Total Marks: <strong className="font-bold">{scheme.total_marks}</strong>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="p-0 overflow-x-auto">
                        <table className="w-full text-left text-sm border-collapse">
                          <thead>
                            <tr className="bg-slate-50/70 border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500">
                              <th className="p-3 w-12 text-center">#</th>
                              <th className="p-3">Criterion / Rubric Name</th>
                              <th className="p-3">Role Access Permissions</th>
                              <th className="p-3 text-right">Max Marks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(scheme.academic_evaluation_criteria || []).sort((a: any, b: any) => a.display_order - b.display_order).map((c: any, index: number) => {
                              const roleInfo = getCriterionRoleInfo(c);
                              const IconComponent = roleInfo.icon;
                              return (
                                <tr key={c.id} className="hover:bg-slate-50/50 transition-colors">
                                  <td className="p-3 text-center text-slate-400 font-medium">{index + 1}</td>
                                  <td className="p-3 text-slate-800 font-medium">
                                    <span>{c.name}</span>
                                    {c.description && (
                                      <p className="text-xs text-slate-400 mt-0.5">{c.description}</p>
                                    )}
                                  </td>
                                  <td className="p-3">
                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${roleInfo.badgeClass}`}>
                                      <IconComponent className="w-3.5 h-3.5" />
                                      {roleInfo.label}
                                    </span>
                                  </td>
                                  <td className="p-3 text-right text-slate-800 font-bold">{c.max_marks}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {isCreating && (
          <div className="border border-indigo-100 rounded-2xl bg-white shadow-xl shadow-indigo-100/40 overflow-hidden transition-all animate-in fade-in duration-200">
            {/* Header */}
            <div className="bg-gradient-to-r from-indigo-50/90 to-slate-50 p-4 sm:p-5 border-b border-indigo-100 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-base sm:text-lg text-indigo-950 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-600" />
                  Create New Scheme Version
                </h3>
                <p className="text-xs text-indigo-600/80 mt-0.5">
                  Define evaluation criteria, assign marks, and configure role access for Supervisors and Evaluators.
                </p>
              </div>
              <button 
                type="button"
                onClick={() => setIsCreating(false)}
                className="text-slate-400 hover:text-slate-600 font-medium text-xs sm:text-sm px-2.5 py-1 rounded-lg hover:bg-slate-200/60 transition-colors"
              >
                Cancel
              </button>
            </div>
            
            <div className="p-4 sm:p-6 space-y-5 sm:space-y-6">
              {/* Scheme Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Scheme Name <span className="text-rose-500">*</span>
                </label>
                <input 
                  type="text"
                  placeholder="e.g., Major Project Final 2026 (v2)"
                  className="w-full px-3.5 py-2.5 sm:py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm text-slate-800 transition-all placeholder:text-slate-400"
                  value={newSchemeName}
                  onChange={e => setNewSchemeName(e.target.value)}
                />
              </div>

              {/* Real-time Role Marks Breakdown Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-blue-50/80 border border-blue-200/80 p-3.5 rounded-xl">
                  <div className="flex items-center justify-between text-blue-700 text-xs font-bold uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-blue-600" /> Supervisor Access
                    </span>
                    <span className="px-1.5 py-0.5 bg-blue-100 rounded text-[11px]">
                      {criteria.filter(c => c.allow_supervisor).length} rubrics
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-blue-900">{computedSupervisorTotal}</span>
                    <span className="text-xs font-semibold text-blue-600">marks</span>
                  </div>
                  <p className="text-[11px] text-blue-600/80 mt-1">Accessible to official Faculty Supervisor</p>
                </div>

                <div className="bg-purple-50/80 border border-purple-200/80 p-3.5 rounded-xl">
                  <div className="flex items-center justify-between text-purple-700 text-xs font-bold uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-purple-600" /> Evaluators Access
                    </span>
                    <span className="px-1.5 py-0.5 bg-purple-100 rounded text-[11px]">
                      {criteria.filter(c => c.allow_evaluator).length} rubrics
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-purple-900">{computedEvaluatorTotal}</span>
                    <span className="text-xs font-semibold text-purple-600">marks</span>
                  </div>
                  <p className="text-[11px] text-purple-600/80 mt-1">Accessible to External / Panel Evaluators</p>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl">
                  <div className="flex items-center justify-between text-slate-700 text-xs font-bold uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Scale className="w-4 h-4 text-slate-600" /> Total Scheme Marks
                    </span>
                    <span className="px-1.5 py-0.5 bg-slate-200/80 rounded text-[11px]">
                      {criteria.length} total rubrics
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-slate-900">{computedSchemeTotal}</span>
                    <span className="text-xs font-semibold text-slate-500">marks</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">Aggregate rubric total across all criteria</p>
                </div>
              </div>

              {/* Criteria List Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-slate-800 text-sm sm:text-base whitespace-nowrap">Criteria & Rubrics List</h4>
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold whitespace-nowrap">
                      {criteria.length} {criteria.length === 1 ? 'criterion' : 'criteria'}
                    </span>
                  </div>
                </div>
                
                <div className="space-y-3 bg-slate-50/80 p-3 sm:p-4 rounded-2xl border border-slate-200">
                  {criteria.length === 0 ? (
                    <div className="text-center py-8 px-4 bg-white rounded-xl border border-dashed border-slate-300">
                      <p className="text-xs sm:text-sm text-slate-500 mb-3">No criteria defined yet for this scheme.</p>
                      <button
                        type="button"
                        onClick={handleAddCriterion}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 text-white rounded-xl text-xs font-semibold hover:bg-indigo-700 transition-colors shadow-sm"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add First Criterion
                      </button>
                    </div>
                  ) : (
                    criteria.map((c, idx) => (
                      <div 
                        key={c.id} 
                        className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-sm transition-all hover:border-slate-300 space-y-3"
                      >
                        {/* Top bar: Criterion index & Delete action */}
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <div className="text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing p-1 -ml-1" title="Drag to reorder">
                              <GripVertical className="h-4 w-4" />
                            </div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold tracking-tight">
                              Criterion #{idx + 1}
                            </span>
                          </div>
                          
                          {criteria.length > 1 && (
                            <button 
                              type="button"
                              onClick={() => handleRemoveCriterion(c.id)}
                              className="inline-flex items-center gap-1 p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors text-xs font-medium"
                              title="Remove this criterion"
                              aria-label={`Remove criterion ${idx + 1}`}
                            >
                              <Trash2 className="h-4 w-4" />
                              <span className="hidden sm:inline text-[11px]">Remove</span>
                            </button>
                          )}
                        </div>

                        {/* Input Row: Name & Max Marks */}
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 items-start">
                          {/* Criterion Name */}
                          <div className="sm:col-span-8 lg:col-span-9 space-y-1.5">
                            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
                              Criterion Name <span className="text-rose-500">*</span>
                            </label>
                            <input 
                              type="text"
                              placeholder="e.g., Model or prototype development, Report Writing"
                              className="w-full px-3.5 py-2.5 sm:py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm text-slate-800 transition-all placeholder:text-slate-400"
                              value={c.name}
                              onChange={e => handleUpdateCriterion(c.id, "name", e.target.value)}
                            />
                          </div>

                          {/* Max Marks */}
                          <div className="sm:col-span-4 lg:col-span-3 space-y-1.5">
                            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
                              Max Marks <span className="text-rose-500">*</span>
                            </label>
                            <div className="relative">
                              <input 
                                type="number"
                                placeholder="0"
                                min="1"
                                className="w-full px-3.5 py-2.5 sm:py-2 pr-14 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm text-slate-800 transition-all font-semibold"
                                value={c.max_marks}
                                onChange={e => handleUpdateCriterion(c.id, "max_marks", e.target.value)}
                              />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 pointer-events-none">
                                marks
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Role Access Selector: Supervisor / Evaluators */}
                        <div className="pt-2 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/60 p-2.5 rounded-lg border border-slate-100">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">Assign Role Access:</span>
                            <span className="text-[11px] text-slate-400">Who is authorized to score this rubric?</span>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {/* Segmented Quick Mode Buttons */}
                            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-xs text-xs">
                              <button
                                type="button"
                                onClick={() => handleSetRoleAccess(c.id, "both")}
                                className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                                  c.applicable_to === "both"
                                    ? "bg-indigo-600 text-white shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                Both (Sup + Eval)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSetRoleAccess(c.id, "supervisor")}
                                className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                                  c.applicable_to === "supervisor"
                                    ? "bg-blue-600 text-white shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                Supervisor Only
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSetRoleAccess(c.id, "evaluator")}
                                className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                                  c.applicable_to === "evaluator"
                                    ? "bg-purple-600 text-white shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                Evaluators Only
                              </button>
                            </div>

                            {/* Checkbox Toggles for Granular Customization */}
                            <div className="flex items-center gap-3 pl-2 border-l border-slate-200 text-xs">
                              <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none text-slate-700">
                                <input
                                  type="checkbox"
                                  checked={c.allow_supervisor}
                                  onChange={() => handleToggleRoleCheckbox(c.id, "supervisor")}
                                  className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500/20 border-slate-300"
                                />
                                <span className={c.allow_supervisor ? "font-bold text-blue-700" : "text-slate-500"}>
                                  Supervisor
                                </span>
                              </label>

                              <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none text-slate-700">
                                <input
                                  type="checkbox"
                                  checked={c.allow_evaluator}
                                  onChange={() => handleToggleRoleCheckbox(c.id, "evaluator")}
                                  className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500/20 border-slate-300"
                                />
                                <span className={c.allow_evaluator ? "font-bold text-purple-700" : "text-slate-500"}>
                                  Evaluators
                                </span>
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}

                  {/* Add Criterion Button */}
                  {criteria.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAddCriterion}
                      className="w-full py-3 px-4 border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-white hover:bg-indigo-50/50 active:bg-indigo-100/60 rounded-xl text-indigo-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.99] group cursor-pointer"
                    >
                      <Plus className="h-4 w-4 text-indigo-600 group-hover:scale-110 transition-transform" />
                      <span>Add Criterion</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons Footer */}
            <div className="bg-slate-50 p-4 sm:p-5 border-t border-slate-200 flex flex-col-reverse sm:flex-row justify-between items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Info className="w-4 h-4 text-indigo-500 shrink-0" />
                <span>
                  Publishing this scheme will lock criteria into an immutable version. Supervisors and Evaluators will only be presented with criteria they have access to.
                </span>
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <button 
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-100 transition-colors text-sm shadow-sm"
                  disabled={saving}
                >
                  Cancel
                </button>
                <button 
                  type="button"
                  onClick={handleCreateScheme}
                  disabled={saving}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors shadow-sm flex items-center justify-center gap-2 text-sm disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Scheme Version"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
