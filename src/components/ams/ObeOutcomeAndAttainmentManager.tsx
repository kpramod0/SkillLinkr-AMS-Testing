"use client";

import React, { useState, useEffect } from "react";
import {
  GraduationCap,
  Layers,
  ArrowRight,
  ShieldCheck,
  Lock,
  Plus,
  RefreshCw,
  Download,
  AlertTriangle,
  CheckCircle,
  FileText,
  Clock,
  TrendingUp,
  Target,
  Sparkles,
  BookOpen,
  Award,
  ChevronRight,
  HelpCircle,
  Filter,
  BarChart3,
  GitBranch,
  Calendar
} from "lucide-react";

interface ObeManagerProps {
  institutionId?: string;
}

export function ObeOutcomeAndAttainmentManager({ institutionId }: ObeManagerProps) {
  const [activeSection, setActiveSection] = useState<"framework" | "mappings" | "config" | "analytics" | "gap" | "history">("framework");
  const [programs, setPrograms] = useState<any[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string>("");
  const [frameworks, setFrameworks] = useState<any[]>([]);
  const [selectedFrameworkId, setSelectedFrameworkId] = useState<string>("");
  const [selectedVersionId, setSelectedVersionId] = useState<string>("");
  const [cycles, setCycles] = useState<any[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState<string>("");

  const [cos, setCos] = useState<any[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [psos, setPsos] = useState<any[]>([]);
  const [critMappings, setCritMappings] = useState<any[]>([]);
  const [coPoMappings, setCoPoMappings] = useState<any[]>([]);

  const [configs, setConfigs] = useState<any[]>([]);
  const [selectedConfigId, setSelectedConfigId] = useState<string>("");

  const [readiness, setReadiness] = useState<any>(null);
  const [latestRun, setLatestRun] = useState<any>(null);
  const [actions, setActions] = useState<any[]>([]);
  const [historicalRuns, setHistoricalRuns] = useState<any[]>([]);
  const [comparison, setComparison] = useState<any>(null);

  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Form states
  const [newProgramCode, setNewProgramCode] = useState("");
  const [newProgramName, setNewProgramName] = useState("");
  const [newFwName, setNewFwName] = useState("");
  const [newRegulation, setNewRegulation] = useState("");
  
  // New CO / PO / PSO
  const [newCoCode, setNewCoCode] = useState("");
  const [newCoTitle, setNewCoTitle] = useState("");
  const [newCoBloom, setNewCoBloom] = useState("APPLY");
  const [newPoCode, setNewPoCode] = useState("");
  const [newPoTitle, setNewPoTitle] = useState("");

  // Improvement actions
  const [newActionOutcomeType, setNewActionOutcomeType] = useState<"COURSE_OUTCOME" | "PROGRAM_OUTCOME">("COURSE_OUTCOME");
  const [newActionOutcomeId, setNewActionOutcomeId] = useState("");
  const [newActionGapSummary, setNewActionGapSummary] = useState("");
  const [newActionDescription, setNewActionDescription] = useState("");
  const [newActionOwner, setNewActionOwner] = useState("");

  const effectiveInstId = institutionId || "11111111-1111-1111-1111-111111111111";

  useEffect(() => {
    loadInitialData();
  }, [effectiveInstId]);

  useEffect(() => {
    if (selectedProgramId) {
      loadFrameworks(selectedProgramId);
    }
  }, [selectedProgramId]);

  useEffect(() => {
    if (selectedVersionId) {
      loadVersionDetails(selectedVersionId);
    }
  }, [selectedVersionId]);

  useEffect(() => {
    if (selectedVersionId && selectedConfigId && selectedCycleId) {
      checkReadiness();
    }
  }, [selectedVersionId, selectedConfigId, selectedCycleId]);

  async function loadInitialData() {
    setLoading(true);
    try {
      // 1. Load Programs
      const pRes = await fetch(`/api/ams/obe/programs?institution_id=${effectiveInstId}`);
      const pJson = await pRes.json();
      if (pJson.programs && pJson.programs.length > 0) {
        setPrograms(pJson.programs);
        setSelectedProgramId(pJson.programs[0].id);
      }

      // 2. Load Cycles
      const cRes = await fetch(`/api/ams/cycles`);
      const cJson = await cRes.json();
      if (cJson.cycles && cJson.cycles.length > 0) {
        setCycles(cJson.cycles);
        setSelectedCycleId(cJson.cycles[0].id);
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function loadFrameworks(progId: string) {
    try {
      const fRes = await fetch(`/api/ams/obe/frameworks?institution_id=${effectiveInstId}&program_id=${progId}`);
      const fJson = await fRes.json();
      if (fJson.frameworks) {
        setFrameworks(fJson.frameworks);
        if (fJson.frameworks.length > 0) {
          setSelectedFrameworkId(fJson.frameworks[0].id);
          const v = fJson.frameworks[0].obe_framework_versions;
          if (v && v.length > 0) {
            setSelectedVersionId(v[0].id);
          }
        } else {
          setSelectedFrameworkId("");
          setSelectedVersionId("");
        }
      }
    } catch (err: any) {
      console.error(err);
    }
  }

  async function loadVersionDetails(verId: string) {
    try {
      // Load COs, POs, PSOs
      const [coRes, poRes, psoRes, coPoRes, critRes] = await Promise.all([
        fetch(`/api/ams/obe/outcomes/co?framework_version_id=${verId}`),
        fetch(`/api/ams/obe/outcomes/po?framework_version_id=${verId}`),
        fetch(`/api/ams/obe/outcomes/pso?framework_version_id=${verId}`),
        fetch(`/api/ams/obe/mappings/co-po?framework_version_id=${verId}`),
        fetch(`/api/ams/obe/mappings/criterion-co?framework_version_id=${verId}`)
      ]);

      const [coJson, poJson, psoJson, coPoJson, critJson] = await Promise.all([
        coRes.json().catch(() => ({})),
        poRes.json().catch(() => ({})),
        psoRes.json().catch(() => ({})),
        coPoRes.json().catch(() => ({})),
        critRes.json().catch(() => ({}))
      ]);

      if (coJson.outcomes) setCos(coJson.outcomes);
      if (poJson.outcomes) setPos(poJson.outcomes);
      if (psoJson.outcomes) setPsos(psoJson.outcomes);
      if (coPoJson.mappings) setCoPoMappings(coPoJson.mappings);
      if (critJson.mappings) setCritMappings(critJson.mappings);

      // Fetch configs
      const cfgRes = await fetch(`/api/ams/obe/attainment/configs?framework_version_id=${verId}`);
      const cfgJson = await cfgRes.json().catch(() => ({}));
      if (cfgJson.configs && cfgJson.configs.length > 0) {
        setConfigs(cfgJson.configs);
        setSelectedConfigId(cfgJson.configs[0].id);
      } else {
        setConfigs([]);
        setSelectedConfigId("");
      }

      // Load improvement actions
      const actRes = await fetch(`/api/ams/obe/actions?institution_id=${effectiveInstId}`);
      const actJson = await actRes.json().catch(() => ({}));
      if (actJson.actions) {
        setActions(actJson.actions);
      }
    } catch (err: any) {
      console.error(err);
    }
  }

  async function checkReadiness() {
    if (!selectedProgramId || !selectedCycleId || !selectedVersionId || !selectedConfigId) return;
    try {
      const url = `/api/ams/obe/attainment/readiness?institution_id=${effectiveInstId}&program_id=${selectedProgramId}&cycle_id=${selectedCycleId}&framework_version_id=${selectedVersionId}&attainment_config_id=${selectedConfigId}`;
      const res = await fetch(url);
      const json = await res.json();
      setReadiness(json);
    } catch (err) {
      console.error(err);
    }
  }

  async function handleCreateProgram() {
    if (!newProgramCode || !newProgramName) return;
    try {
      const res = await fetch("/api/ams/obe/programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ institutionId: effectiveInstId, code: newProgramCode, name: newProgramName })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMessage({ type: "success", text: `Academic Program "${json.program.code}" registered successfully` });
        setNewProgramCode("");
        setNewProgramName("");
        loadInitialData();
      } else {
        setStatusMessage({ type: "error", text: json.message || "Failed to create program" });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message });
    }
  }

  async function handleCreateFramework() {
    if (!selectedProgramId || !newFwName || !newRegulation) return;
    try {
      const res = await fetch("/api/ams/obe/frameworks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId: effectiveInstId,
          programId: selectedProgramId,
          name: newFwName,
          regulationIdentifier: newRegulation
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMessage({ type: "success", text: `OBE Framework "${json.framework.name}" created with Draft Version 1` });
        setNewFwName("");
        setNewRegulation("");
        loadFrameworks(selectedProgramId);
      } else {
        setStatusMessage({ type: "error", text: json.message || "Failed to create framework" });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message });
    }
  }

  async function handleAddCo() {
    if (!selectedVersionId || !newCoCode || !newCoTitle) return;
    try {
      const res = await fetch("/api/ams/obe/outcomes/co", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          frameworkVersionId: selectedVersionId,
          code: newCoCode,
          title: newCoTitle,
          bloomTaxonomyLevel: newCoBloom
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMessage({ type: "success", text: `Course Outcome ${newCoCode} added` });
        setNewCoCode("");
        setNewCoTitle("");
        loadVersionDetails(selectedVersionId);
      } else {
        setStatusMessage({ type: "error", text: json.message || "Failed to add CO" });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message });
    }
  }

  async function handleAddPo() {
    if (!selectedVersionId || !newPoCode || !newPoTitle) return;
    try {
      const res = await fetch("/api/ams/obe/outcomes/po", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          frameworkVersionId: selectedVersionId,
          code: newPoCode,
          title: newPoTitle
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMessage({ type: "success", text: `Program Outcome ${newPoCode} added` });
        setNewPoCode("");
        setNewPoTitle("");
        loadVersionDetails(selectedVersionId);
      } else {
        setStatusMessage({ type: "error", text: json.message || "Failed to add PO" });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message });
    }
  }

  async function handleActivateVersion() {
    if (!selectedVersionId) return;
    try {
      const res = await fetch(`/api/ams/obe/frameworks/versions/${selectedVersionId}/activate`, { method: "POST" });
      const json = await res.json();
      if (json.success) {
        setStatusMessage({ type: "success", text: "Framework Version activated for official academic attainment mapping" });
        loadFrameworks(selectedProgramId);
      } else {
        setStatusMessage({ type: "error", text: json.message || "Activation failed" });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message });
    }
  }

  async function handleLockVersion() {
    if (!selectedVersionId) return;
    try {
      const res = await fetch(`/api/ams/obe/frameworks/versions/${selectedVersionId}/lock`, { method: "POST" });
      const json = await res.json();
      if (json.success) {
        setStatusMessage({ type: "success", text: "Framework Version locked and permanently immutable" });
        loadFrameworks(selectedProgramId);
      } else {
        setStatusMessage({ type: "error", text: json.message || "Lock failed" });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message });
    }
  }

  async function handleCalculateAttainment() {
    if (!selectedProgramId || !selectedCycleId || !selectedVersionId || !selectedConfigId) return;
    setLoading(true);
    setStatusMessage({ type: "info", text: "Calculating OBE outcome attainment from official finalized results..." });
    try {
      const res = await fetch("/api/ams/obe/attainment/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId: effectiveInstId,
          programId: selectedProgramId,
          cycleId: selectedCycleId,
          frameworkVersionId: selectedVersionId,
          attainmentConfigId: selectedConfigId
        })
      });
      const json = await res.json();
      if (json.success) {
        setLatestRun(json.run);
        setStatusMessage({ type: "success", text: `Attainment Run Version ${json.run.run_version} calculated and verified successfully` });
        setActiveSection("analytics");
      } else {
        setStatusMessage({ type: "error", text: `Calculation Blocked: ${json.message}` });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateAction() {
    if (!newActionGapSummary || !newActionDescription || !latestRun) return;
    try {
      const res = await fetch("/api/ams/obe/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId: effectiveInstId,
          programId: selectedProgramId,
          cycleId: selectedCycleId,
          attainmentRunId: latestRun.id,
          outcomeType: newActionOutcomeType,
          outcomeId: newActionOutcomeId || "00000000-0000-0000-0000-000000000000",
          gapSummary: newActionGapSummary,
          actionDescription: newActionDescription,
          ownerText: newActionOwner
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMessage({ type: "success", text: "Continuous Improvement Action recorded in Institutional Register" });
        setNewActionGapSummary("");
        setNewActionDescription("");
        setNewActionOwner("");
        loadVersionDetails(selectedVersionId);
      } else {
        setStatusMessage({ type: "error", text: json.message || "Failed to record action" });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message });
    }
  }

  const currentVersion = frameworks
    .find((f) => f.id === selectedFrameworkId)
    ?.obe_framework_versions?.find((v: any) => v.id === selectedVersionId);

  return (
    <div className="space-y-6 text-slate-800">
      {/* Top Banner - Clean Light AMS Style */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs shrink-0">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                OBE Outcome Mapping & Accreditation Analytics
              </h1>
              <span className="text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200/80 px-2.5 py-0.5 rounded-full font-semibold">
                Phase E6
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              University-Ready CO/PO/PSO Mapping, Direct Attainment Analytics & Institutional Evidence Engine
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1 bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-semibold rounded-full flex items-center gap-1.5 shadow-2xs">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Official Evidence Engine
          </span>
          <span className="px-3 py-1 bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-full shadow-2xs">
            Marks Immutable
          </span>
        </div>
      </div>

      {/* Status Alert */}
      {statusMessage && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center justify-between shadow-xs transition-all ${
            statusMessage.type === "success"
              ? "bg-emerald-50/90 border-emerald-200 text-emerald-800"
              : statusMessage.type === "error"
              ? "bg-rose-50/90 border-rose-200 text-rose-800"
              : "bg-indigo-50/90 border-indigo-200 text-indigo-800"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {statusMessage.type === "success" && <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />}
            {statusMessage.type === "error" && <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />}
            {statusMessage.type === "info" && <RefreshCw className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />}
            <span className="font-medium text-xs sm:text-sm">{statusMessage.text}</span>
          </div>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-xs font-semibold px-2 py-1 rounded hover:bg-black/5 transition cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Scope Selector Bar - Clean White Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-indigo-500" /> Academic Program
          </label>
          <select
            value={selectedProgramId}
            onChange={(e) => setSelectedProgramId(e.target.value)}
            className="w-full bg-slate-50 hover:bg-slate-100/60 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-slate-800 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
          >
            {programs.length === 0 ? (
              <option value="">No academic programs found</option>
            ) : (
              programs.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.code}] {p.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-indigo-500" /> Academic Cycle
          </label>
          <select
            value={selectedCycleId}
            onChange={(e) => setSelectedCycleId(e.target.value)}
            className="w-full bg-slate-50 hover:bg-slate-100/60 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-slate-800 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
          >
            {cycles.length === 0 ? (
              <option value="">No active cycles found</option>
            ) : (
              cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-indigo-500" /> OBE Framework
          </label>
          <select
            value={selectedFrameworkId}
            onChange={(e) => {
              setSelectedFrameworkId(e.target.value);
              const fw = frameworks.find((f) => f.id === e.target.value);
              if (fw?.obe_framework_versions?.length > 0) {
                setSelectedVersionId(fw.obe_framework_versions[0].id);
              } else {
                setSelectedVersionId("");
              }
            }}
            className="w-full bg-slate-50 hover:bg-slate-100/60 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-slate-800 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
          >
            {frameworks.length === 0 ? (
              <option value="">No frameworks registered</option>
            ) : (
              frameworks.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.regulation_identifier})
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
            <GitBranch className="w-3.5 h-3.5 text-indigo-500" /> Framework Version
          </label>
          <select
            value={selectedVersionId}
            onChange={(e) => setSelectedVersionId(e.target.value)}
            className="w-full bg-slate-50 hover:bg-slate-100/60 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-slate-800 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
          >
            {(() => {
              const currentFw = frameworks.find((f) => f.id === selectedFrameworkId);
              const vers = currentFw?.obe_framework_versions || [];
              if (vers.length === 0) {
                return <option value="">No versions available</option>;
              }
              return vers.map((v: any) => (
                <option key={v.id} value={v.id}>
                  Version {v.version_number} [{v.status}]
                </option>
              ));
            })()}
          </select>
        </div>
      </div>

      {/* Navigation Sub-Tabs - Clean White Theme */}
      <div className="border-b border-slate-200 flex space-x-2 text-sm overflow-x-auto pb-1">
        {[
          { id: "framework", label: "OBE Framework & Outcomes", icon: Layers },
          { id: "mappings", label: "Outcome Mappings", icon: GitBranch },
          { id: "config", label: "Attainment Methodology", icon: Target },
          { id: "analytics", label: "Attainment Analytics", icon: BarChart3 },
          { id: "gap", label: "Gap & Improvement", icon: TrendingUp },
          { id: "history", label: "Historical Comparison", icon: Clock }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer ${
                isActive
                  ? "bg-indigo-50 text-indigo-700 border border-indigo-200/90 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent"
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? "text-indigo-600" : "text-slate-400"}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: FRAMEWORK & OUTCOMES */}
      {activeSection === "framework" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Create Program */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
              <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-600" /> Register Academic Program
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Define degree programs (e.g., B.Tech CSE) for institutional accreditation scope.
              </p>
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Program Code (e.g. BTECH-CSE)
                  </label>
                  <input
                    type="text"
                    value={newProgramCode}
                    onChange={(e) => setNewProgramCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                    placeholder="CSE"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Program Full Name</label>
                  <input
                    type="text"
                    value={newProgramName}
                    onChange={(e) => setNewProgramName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                    placeholder="B.Tech Computer Science & Engineering"
                  />
                </div>
                <button
                  onClick={handleCreateProgram}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs hover:shadow transition cursor-pointer"
                >
                  Create Program
                </button>
              </div>
            </div>

            {/* Create Framework */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
              <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600" /> Create OBE Framework
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Establish curriculum regulations with versioned outcomes and calculation rules.
              </p>
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Regulation / Curriculum Identifier (e.g. R2024)
                  </label>
                  <input
                    type="text"
                    value={newRegulation}
                    onChange={(e) => setNewRegulation(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                    placeholder="R2024"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Framework Title</label>
                  <input
                    type="text"
                    value={newFwName}
                    onChange={(e) => setNewFwName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                    placeholder="OBE Outcome Framework R2024"
                  />
                </div>
                <button
                  onClick={handleCreateFramework}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs hover:shadow transition cursor-pointer"
                >
                  Create Framework
                </button>
              </div>
            </div>
          </div>

          {/* Version Status and Management Card */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-600">
                <GitBranch className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Selected Framework Version Status</span>
                <span className="font-bold text-sm text-slate-900">
                  {currentVersion ? `Version ${currentVersion.version_number}` : "No Version Selected"} •{" "}
                  <span
                    className={`font-semibold ${
                      currentVersion?.status === "LOCKED"
                        ? "text-slate-700"
                        : currentVersion?.status === "ACTIVE"
                        ? "text-emerald-600"
                        : "text-amber-600"
                    }`}
                  >
                    {currentVersion?.status || "N/A"}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleActivateVersion}
                disabled={!selectedVersionId || currentVersion?.status === "LOCKED"}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <CheckCircle className="w-3.5 h-3.5" /> Activate Version
              </button>
              <button
                onClick={handleLockVersion}
                disabled={!selectedVersionId || currentVersion?.status === "LOCKED"}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" /> Lock Version (Immutable)
              </button>
            </div>
          </div>

          {/* Quick Add Outcomes Container */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Course Outcomes Card */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Award className="w-4 h-4 text-indigo-600" /> Course Outcomes (COs)
                  </h3>
                  <p className="text-xs text-slate-500">Subject/Project-specific competencies</p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-100">
                  {cos.length} Defined
                </span>
              </div>

              {currentVersion?.status !== "LOCKED" && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl mb-4 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="CO Code (e.g. CO1)"
                      value={newCoCode}
                      onChange={(e) => setNewCoCode(e.target.value)}
                      className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                    />
                    <select
                      value={newCoBloom}
                      onChange={(e) => setNewCoBloom(e.target.value)}
                      className="bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-800"
                    >
                      <option value="REMEMBER">REMEMBER</option>
                      <option value="UNDERSTAND">UNDERSTAND</option>
                      <option value="APPLY">APPLY</option>
                      <option value="ANALYZE">ANALYZE</option>
                      <option value="EVALUATE">EVALUATE</option>
                      <option value="CREATE">CREATE</option>
                    </select>
                    <button
                      onClick={handleAddCo}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold py-1.5 transition"
                    >
                      Add CO
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="CO Description / Title"
                    value={newCoTitle}
                    onChange={(e) => setNewCoTitle(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </div>
              )}

              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {cos.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">No Course Outcomes configured yet.</p>
                ) : (
                  cos.map((co) => (
                    <div key={co.id} className="py-2.5 flex justify-between items-start text-xs">
                      <div>
                        <span className="font-bold text-indigo-600 mr-2">{co.code}</span>
                        <span className="text-slate-800 font-medium">{co.title}</span>
                      </div>
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px] font-semibold">
                        {co.bloom_taxonomy_level || "APPLY"}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Program Outcomes Card */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Target className="w-4 h-4 text-indigo-600" /> Program Outcomes (POs)
                  </h3>
                  <p className="text-xs text-slate-500">Graduate attributes and universal program competencies</p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-100">
                  {pos.length} Defined
                </span>
              </div>

              {currentVersion?.status !== "LOCKED" && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl mb-4 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="PO Code (e.g. PO1)"
                      value={newPoCode}
                      onChange={(e) => setNewPoCode(e.target.value)}
                      className="col-span-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                    />
                    <button
                      onClick={handleAddPo}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold py-1.5 transition"
                    >
                      Add PO
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="PO Description (e.g. Engineering Knowledge)"
                    value={newPoTitle}
                    onChange={(e) => setNewPoTitle(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </div>
              )}

              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {pos.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">No Program Outcomes configured yet.</p>
                ) : (
                  pos.map((po) => (
                    <div key={po.id} className="py-2.5 flex justify-between items-start text-xs">
                      <div>
                        <span className="font-bold text-indigo-600 mr-2">{po.code}</span>
                        <span className="text-slate-800 font-medium">{po.title}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: OUTCOME MAPPINGS */}
      {activeSection === "mappings" && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-indigo-600" /> CO-PO & CO-PSO Mapping Matrix
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Strengths: 1 = Slight (Low), 2 = Moderate (Medium), 3 = Substantial (High).
            </p>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Course Outcome</th>
                    <th className="py-3 px-4">Target Program Outcome</th>
                    <th className="py-3 px-4">Strength (1-3)</th>
                    <th className="py-3 px-4">Correlation Justification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {coPoMappings.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        No active mappings defined for this framework version.
                      </td>
                    </tr>
                  ) : (
                    coPoMappings.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4 font-bold text-indigo-600">
                          {m.course_outcomes?.code || "CO"}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {m.program_outcomes?.code || "PO"}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              m.mapping_strength === 3
                                ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                : m.mapping_strength === 2
                                ? "bg-blue-50 text-blue-700 border border-blue-200"
                                : "bg-slate-100 text-slate-700 border border-slate-200"
                            }`}
                          >
                            Level {m.mapping_strength}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          {m.justification || "Standard curriculum correlation"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: ATTAINMENT METHODOLOGY & CONFIG */}
      {activeSection === "config" && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
              <Target className="w-4 h-4 text-indigo-600" /> Attainment Calculation Configurations
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Direct & indirect assessment weighting and threshold formulas for accreditation analytics.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {configs.map((cfg) => (
                <div
                  key={cfg.id}
                  className={`p-5 rounded-2xl border transition-all ${
                    selectedConfigId === cfg.id
                      ? "bg-indigo-50/40 border-indigo-300 shadow-xs"
                      : "bg-slate-50/60 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{cfg.name}</h4>
                      <span className="text-[11px] text-slate-500 uppercase font-semibold">
                        Method: {cfg.methodology}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded text-[11px] font-bold">
                      Target: {cfg.target_attainment_percentage}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 mt-2">
                    <div>Direct Weight: <span className="font-semibold text-slate-800">{cfg.direct_weight_percentage}%</span></div>
                    <div>Indirect Weight: <span className="font-semibold text-slate-800">{cfg.indirect_weight_percentage}%</span></div>
                    <div>Level 1 Threshold: <span className="font-semibold text-slate-800">{cfg.level_1_threshold_percentage}%</span></div>
                    <div>Level 3 Threshold: <span className="font-semibold text-slate-800">{cfg.level_3_threshold_percentage}%</span></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: ANALYTICS & CALCULATION */}
      {activeSection === "analytics" && (
        <div className="space-y-6">
          {/* Readiness Card */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Target className="w-4 h-4 text-indigo-600" /> Official Attainment Calculation Readiness
                </h3>
                <p className="text-xs text-slate-500">
                  Pre-flight validation verifying finalized project results and locked outcome policies.
                </p>
              </div>
              <button
                onClick={handleCalculateAttainment}
                disabled={loading || (readiness && !readiness.isReady)}
                className={`px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-xs transition cursor-pointer ${
                  readiness?.isReady
                    ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-100"
                    : "bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200"
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Calculate Attainment Run
              </button>
            </div>

            {readiness && (
              <div className="text-xs space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 font-medium">Readiness Verdict:</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded-md text-[11px] ${
                      readiness.isReady
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-700 border border-amber-200"
                    }`}
                  >
                    {readiness.status}
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-slate-700">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="text-slate-500 block text-[11px]">Finalized Results</span>
                    <span className="font-bold text-slate-900 text-base">{readiness.finalizedCount}</span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="text-slate-500 block text-[11px]">Published Results</span>
                    <span className="font-bold text-slate-900 text-base">{readiness.publishedCount}</span>
                  </div>
                </div>
                {readiness.blockingReasons?.length > 0 && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs">
                    <p className="font-bold mb-1 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Preconditions Blocking Calculation:
                    </p>
                    <ul className="list-disc list-inside space-y-0.5 text-amber-700">
                      {readiness.blockingReasons.map((r: string, idx: number) => (
                        <li key={idx}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Latest Run Results */}
          {latestRun && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-6">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Award className="w-4 h-4 text-emerald-600" /> Attainment Run Version {latestRun.run_version}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Calculated At: {new Date(latestRun.calculated_at).toLocaleString()} • Fingerprint:{" "}
                      <span className="font-mono">{latestRun.source_fingerprint?.slice(0, 16)}...</span>
                    </p>
                  </div>
                  <span className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold rounded-full">
                    {latestRun.status}
                  </span>
                </div>

                {/* Course Outcomes Attainment Table */}
                <h4 className="text-sm font-bold text-slate-800 mb-3">Course Outcomes Attainment</h4>
                <div className="overflow-x-auto border border-slate-200 rounded-xl mb-6">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                      <tr>
                        <th className="py-3 px-4">CO Code</th>
                        <th className="py-3 px-4">Title</th>
                        <th className="py-3 px-4">Direct Metric</th>
                        <th className="py-3 px-4">Attainment Level</th>
                        <th className="py-3 px-4">Target</th>
                        <th className="py-3 px-4">Gap</th>
                        <th className="py-3 px-4">Accreditation Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {latestRun.coResults?.map((c: any) => (
                        <tr key={c.id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-4 font-bold text-indigo-600">{c.course_outcomes?.code}</td>
                          <td className="py-3 px-4 text-slate-800 font-medium">{c.course_outcomes?.title}</td>
                          <td className="py-3 px-4 font-bold text-slate-900">{c.direct_metric}%</td>
                          <td className="py-3 px-4 font-semibold text-slate-700">{c.attainment_level}</td>
                          <td className="py-3 px-4 text-slate-500">
                            {c.target_metric !== null ? `${c.target_metric}%` : "N/A"}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-600">
                            {c.gap !== null ? `${c.gap}%` : "N/A"}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                c.target_met
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}
                            >
                              {c.target_met ? "MET" : "GAP"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Program Outcomes Attainment Table */}
                <h4 className="text-sm font-bold text-slate-800 mb-3">Program Outcomes Attainment</h4>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                      <tr>
                        <th className="py-3 px-4">PO Code</th>
                        <th className="py-3 px-4">Title</th>
                        <th className="py-3 px-4">Attainment Metric</th>
                        <th className="py-3 px-4">Level</th>
                        <th className="py-3 px-4">Target</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Contributing Course Outcomes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {latestRun.poResults?.map((p: any) => (
                        <tr key={p.id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-4 font-bold text-indigo-600">{p.program_outcomes?.code}</td>
                          <td className="py-3 px-4 text-slate-800 font-medium">{p.program_outcomes?.title}</td>
                          <td className="py-3 px-4 font-bold text-slate-900">{p.attainment_metric}%</td>
                          <td className="py-3 px-4 font-semibold text-slate-700">{p.attainment_level}</td>
                          <td className="py-3 px-4 text-slate-500">
                            {p.target_metric !== null ? `${p.target_metric}%` : "N/A"}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                p.target_met
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}
                            >
                              {p.target_met ? "MET" : "GAP"}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-[11px] text-slate-500 font-mono">
                            {(p.contributing_cos || []).map((x: any) => `${x.coCode} (${x.mappingStrength})`).join(", ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 5: GAP & CONTINUOUS IMPROVEMENT */}
      {activeSection === "gap" && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-600" /> Continuous Improvement Action Plan
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Formal action register mandated by national accreditation boards for deficient attainment thresholds.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm mb-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Gap Summary</label>
                <input
                  type="text"
                  value={newActionGapSummary}
                  onChange={(e) => setNewActionGapSummary(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  placeholder="CO3 design rubric attained 58% vs 65% target"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Improvement Action</label>
                <input
                  type="text"
                  value={newActionDescription}
                  onChange={(e) => setNewActionDescription(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  placeholder="Introduce supplementary design methodology workshop"
                />
              </div>
            </div>
            <button
              onClick={handleCreateAction}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs hover:shadow transition cursor-pointer"
            >
              Record Improvement Action
            </button>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <h4 className="text-sm font-bold text-slate-800 mb-3">Institutional Improvement Register</h4>
            <div className="space-y-3">
              {actions.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">No continuous improvement actions registered.</p>
              ) : (
                actions.map((act) => (
                  <div
                    key={act.id}
                    className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl flex justify-between items-start text-xs hover:bg-slate-100/60 transition"
                  >
                    <div>
                      <span className="font-bold text-indigo-600 uppercase text-[11px] block">{act.outcome_type}</span>
                      <p className="text-slate-900 font-semibold mt-1">{act.gap_summary}</p>
                      <p className="text-slate-600 mt-0.5">{act.action_description}</p>
                    </div>
                    <span className="px-2.5 py-1 bg-white border border-slate-200 text-slate-700 rounded-md font-bold text-[10px] shadow-2xs">
                      {act.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: HISTORICAL COMPARISON */}
      {activeSection === "history" && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-600" /> Historical Cycle-Over-Cycle Comparison
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Longitudinal outcome attainment progress across consecutive graduating batches.
            </p>
            <div className="p-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
              <BarChart3 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-medium">Select multiple cycles to generate multi-year attainment trend analysis.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
