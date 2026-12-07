"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { 
  Search, 
  Briefcase, 
  FileSpreadsheet, 
  Eye, 
  Filter, 
  User, 
  Users, 
  CheckCircle, 
  Clock, 
  ArrowRight,
  Download,
  ChevronDown,
  Loader2
} from "lucide-react";

export function AmsProjectsManager({ access, onSwitchToReports }: { access: any; onSwitchToReports?: () => void }) {
  const [allocations, setAllocations] = useState<any[]>([]);
  const [cycles, setCycles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedCycle, setSelectedCycle] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("");

  const [selectedProject, setSelectedProject] = useState<any | null>(null);

  // Export menu & state
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [exportLoading, setExportLoading] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchAllocations();
    fetchCycles();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const fetchCycles = async () => {
    try {
      const url = "/api/ams/cycles" + (access?.institutionId ? `?institution_id=${access.institutionId}` : "");
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setCycles(Array.isArray(data) ? data : (data.cycles || []));
      }
    } catch (err) {
      console.error("Failed to fetch cycles in projects:", err);
    }
  };

  const fetchAllocations = async () => {
    setLoading(true);
    try {
      const url = "/api/ams/allocations" + (access?.institutionId ? `?institution_id=${access.institutionId}` : "");
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to fetch projects");
      const data = await res.json();
      setAllocations(Array.isArray(data) ? data : (data.allocations || []));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const cycleMap = useMemo(() => {
    const map = new Map<string, string>();
    cycles.forEach((c: any) => {
      if (c.id) map.set(c.id, c.name || `Cycle (${c.id.substring(0, 8)})`);
    });
    allocations.forEach((a: any) => {
      if (a.cycle_id && !map.has(a.cycle_id)) {
        map.set(a.cycle_id, a.academic_cycles?.name || a.cycle_name || `Cycle (${a.cycle_id.substring(0, 8)})`);
      }
    });
    return map;
  }, [cycles, allocations]);

  const cycleOptions = useMemo(() => {
    const list: { id: string; name: string }[] = [];
    cycleMap.forEach((name, id) => {
      list.push({ id, name });
    });
    return list;
  }, [cycleMap]);

  const filteredAllocations = allocations.filter(a => {
    if (selectedCycle && a.cycle_id !== selectedCycle) return false;
    if (selectedStatus && a.status !== selectedStatus) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!a.project_id_code?.toLowerCase().includes(q) &&
          !a.team_name_snapshot?.toLowerCase().includes(q) &&
          !a.faculty_user?.verified_email?.toLowerCase().includes(q) &&
          !a.faculty_name?.toLowerCase().includes(q) &&
          !a.faculty_email?.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const handleExport = async (type: "allocations" | "progress_reports" | "evaluations", format: "xlsx" | "csv" = "xlsx", specificProjectCodes?: string[]) => {
    try {
      setExportLoading(`${type}-${format}`);
      const body: any = {
        type,
        format,
        cycleMode: selectedCycle ? "single" : "all",
        cycleIds: selectedCycle ? [selectedCycle] : undefined,
        status: selectedStatus || "all",
        institution_id: access?.institutionId,
      };

      if (specificProjectCodes && specificProjectCodes.length > 0) {
        body.projectCodes = specificProjectCodes;
      }

      const res = await fetch("/api/ams/exports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to generate export");
      }

      const contentDisposition = res.headers.get("content-disposition");
      let filename = `SkillLinkr_${type}_${new Date().toISOString().slice(0, 10)}.${format}`;
      if (contentDisposition && contentDisposition.includes("filename=")) {
        const match = contentDisposition.match(/filename="?([^";]+)"?/);
        if (match && match[1]) filename = match[1];
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert("Export failed: " + (err.message || "Unknown error"));
    } finally {
      setExportLoading(null);
      setIsExportMenuOpen(false);
    }
  };

  if (loading) return <div className="text-center py-8 text-slate-500">Loading projects...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">Projects Overview</h2>
          <p className="text-sm text-[#6b6b80] mt-1">Official AMS-managed projects and team assignments.</p>
        </div>

        {/* Institutional Export Menu matching Main SkillLinkr format */}
        <div className="relative" ref={exportMenuRef}>
          <button
            type="button"
            onClick={() => setIsExportMenuOpen(prev => !prev)}
            disabled={exportLoading !== null}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs rounded-xl shadow-sm hover:shadow transition-all border border-amber-600/30 cursor-pointer disabled:opacity-50"
          >
            {exportLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Export Records</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-80" />
          </button>

          {isExportMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-72 p-2 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="px-3 py-2 border-b border-slate-100">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 block">
                  Faculty & Projects Export
                </span>
                <span className="text-[10px] text-slate-500">
                  Formatted spreadsheet (.xlsx) or CSV
                </span>
              </div>

              <div className="py-1 space-y-1">
                <button
                  type="button"
                  onClick={() => handleExport("allocations", "xlsx")}
                  className="w-full flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-amber-50 text-left transition-colors cursor-pointer group"
                >
                  <FileSpreadsheet className="h-4 w-4 text-amber-500 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">All Allocated Students (.xlsx / AMS)</div>
                    <div className="text-[10px] text-slate-500">Roster of all projects with cycle, faculty & student records</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleExport("allocations", "csv")}
                  className="w-full flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-amber-50 text-left transition-colors cursor-pointer group"
                >
                  <Download className="h-4 w-4 text-amber-500 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Allocated Students (.csv)</div>
                    <div className="text-[10px] text-slate-500">Raw tabular data export</div>
                  </div>
                </button>

                <div className="border-t border-slate-100 my-1 pt-1">
                  <button
                    type="button"
                    onClick={() => handleExport("progress_reports", "xlsx")}
                    className="w-full flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-indigo-50 text-left transition-colors cursor-pointer group"
                  >
                    <Users className="h-4 w-4 text-indigo-500 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                    <div>
                      <div className="text-xs font-bold text-slate-800">Progress Reviews (.xlsx / AMS)</div>
                      <div className="text-[10px] text-slate-500">Consolidated meeting reviews across all teams</div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-sm flex items-center justify-between">
          <span>Failed to load allocations: {error}</span>
          <button onClick={() => fetchAllocations()} className="underline font-bold ml-2">Retry</button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[250px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input 
              type="text"
              placeholder="Search by Project Name, Project ID, or Faculty..."
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <select 
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            value={selectedCycle}
            onChange={e => setSelectedCycle(e.target.value)}
          >
            <option value="">All Cycles</option>
            {cycleOptions.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select 
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white"
            value={selectedStatus}
            onChange={e => setSelectedStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500">
                <th className="p-4 font-semibold">Project</th>
                <th className="p-4 font-semibold">Faculty</th>
                <th className="p-4 font-semibold">Team</th>
                <th className="p-4 font-semibold">Progress</th>
                <th className="p-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAllocations.map(alloc => {
                const roster = alloc.academic_project_rosters?.[0];
                const memberCount = roster?.academic_project_roster_members?.length || 0;
                const reports = alloc.academic_progress_reports || [];
                const amsReports = reports.filter((r: any) => r.share_with_academic);
                const lastReport = amsReports.length > 0 
                  ? new Date(Math.max(...amsReports.map((r:any) => new Date(r.meeting_time).getTime()))) 
                  : null;

                const projectName = alloc.team_name_snapshot || alloc.project_id_code;
                const projectId = alloc.project_id_code?.toUpperCase();

                return (
                  <tr key={alloc.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="p-4">
                      {/* 1. Proper Project Name as Title */}
                      <div className="text-sm font-bold text-[#1a1a2e] tracking-tight">
                        {projectName}
                      </div>

                      {/* 2. Clear Project ID Badge */}
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">PROJECT ID:</span>
                        <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200/90 px-1.5 py-0.5 rounded shadow-xs">
                          {projectId}
                        </span>
                      </div>

                      {/* 3. Badges: Domain, Cycle & Status */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {alloc.project_domain && (
                          <span className="text-[11px] font-medium text-purple-700 bg-purple-50 border border-purple-200/80 inline-block px-1.5 py-0.5 rounded">
                            Domain: {alloc.project_domain}
                          </span>
                        )}
                        {alloc.cycle_id && (
                          <span className="text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200/80 inline-block px-1.5 py-0.5 rounded">
                            Cycle: {cycleMap.get(alloc.cycle_id) || alloc.academic_cycles?.name || alloc.cycle_name || `Cycle (${alloc.cycle_id.substring(0, 8)})`}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider bg-slate-100 inline-block px-1.5 py-0.5 rounded font-medium">
                          {alloc.status}
                        </span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-medium text-slate-700">{alloc.faculty_user?.verified_email || alloc.faculty_email || alloc.faculty_name || 'Faculty Mentor'}</div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm text-slate-600 flex items-center gap-1">
                        <Users className="h-3 w-3" /> {memberCount} Members
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">Roster v{roster?.version || 1}</div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-medium text-indigo-600">{amsReports.length} Shared</div>
                      {lastReport && (
                        <div className="text-xs text-slate-400 mt-0.5">{lastReport.toLocaleDateString()}</div>
                      )}
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleExport("allocations", "xlsx", [alloc.project_id_code])}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-amber-700 bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 rounded-lg transition-all shadow-xs cursor-pointer"
                          title="Export this project record (.xlsx)"
                        >
                          <Download className="w-3.5 h-3.5 text-amber-500" />
                          <span>Export</span>
                        </button>
                        <button 
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setSelectedProject(alloc); }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-600 hover:text-white bg-indigo-50 hover:bg-indigo-600 rounded-lg transition-all shadow-sm hover:shadow border border-indigo-200 hover:border-indigo-600 cursor-pointer"
                          title="View team details and roster"
                        >
                          <span>Details</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAllocations.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">
                    No official projects found matching the filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedProject && (
        <ProjectDetailModal 
          project={selectedProject} 
          cycleMap={cycleMap}
          onClose={() => setSelectedProject(null)} 
          onSwitchToReports={onSwitchToReports}
          onExportProject={() => handleExport("allocations", "xlsx", [selectedProject.project_id_code])}
        />
      )}
    </div>
  );
}

function ProjectDetailModal({ 
  project, 
  cycleMap, 
  onClose, 
  onSwitchToReports,
  onExportProject 
}: { 
  project: any; 
  cycleMap?: Map<string, string>; 
  onClose: () => void; 
  onSwitchToReports?: () => void;
  onExportProject?: () => void;
}) {
  const roster = project.academic_project_rosters?.[0];
  const members = roster?.academic_project_roster_members || [];
  const reports = (project.academic_progress_reports || []).filter((r: any) => r.share_with_academic);
  const cycleName = (cycleMap && project.cycle_id ? cycleMap.get(project.cycle_id) : null) || project.academic_cycles?.name || project.cycle_name || (project.cycle_id ? `Cycle (${project.cycle_id.substring(0, 8)})` : 'Not Assigned');
  const projectName = project.team_name_snapshot || project.project_id_code;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl flex flex-col my-8">
        <div className="p-6 border-b border-slate-200 bg-slate-50 flex justify-between items-start sticky top-0 z-10 rounded-t-2xl">
          <div>
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Project Details</div>
            <h3 className="text-xl font-bold text-slate-800 mt-1">{projectName}</h3>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">PROJECT ID:</span>
              <span className="uppercase font-mono font-bold text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded shadow-xs">
                {project.project_id_code?.toUpperCase()}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {onExportProject && (
              <button
                type="button"
                onClick={onExportProject}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-all shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export (.xlsx)</span>
              </button>
            )}
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-2xl font-light leading-none">&times;</button>
          </div>
        </div>
        
        <div className="p-6 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-6">
              <div>
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Project Information</h4>
                <div className="bg-slate-50 rounded-lg p-4 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-slate-500">Project Name</span>
                    <span className="text-sm font-bold text-slate-800 text-right">{projectName}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-slate-500">Project ID</span>
                    <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      {project.project_id_code?.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-slate-500">Status</span>
                    <span className="text-xs font-semibold text-slate-700 bg-slate-200/80 px-2 py-0.5 rounded uppercase tracking-wider">{project.status}</span>
                  </div>
                  {project.project_domain && (
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-slate-500">Academic Domain</span>
                      <span className="text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded">{project.project_domain}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-slate-500">Allocated At</span>
                    <span className="text-sm font-medium text-slate-800">{new Date(project.allocated_at).toLocaleDateString()}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-slate-500">Academic Cycle</span>
                    <div className="text-right">
                      <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        {cycleName}
                      </span>
                      {project.cycle_id && (
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          ID: {project.cycle_id}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-slate-500">Faculty Supervisor</span>
                    <span className="text-sm font-medium text-slate-800">{project.faculty_user?.verified_email || project.faculty_email || 'Unknown'}</span>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Current Roster (v{roster?.version || 1})</h4>
                <div className="bg-slate-50 rounded-lg p-4">
                  <div className="space-y-2">
                    {members.map((m: any) => (
                      <div key={m.id} className="flex justify-between items-center py-1 border-b border-slate-100 last:border-0">
                        <span className="text-sm text-slate-700">{m.external_users?.verified_email || m.student_id}</span>
                        <span className="text-xs font-medium text-indigo-600 uppercase">{m.role}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-200 flex justify-between">
                    <span className="text-sm font-semibold text-slate-600">Capacity Consumed</span>
                    <span className="text-sm font-bold text-slate-800">{members.length} Students</span>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Roster History</h4>
                <div className="bg-slate-50 rounded-lg p-4 space-y-3">
                  {(project.academic_project_rosters || []).sort((a:any, b:any) => b.version - a.version).map((r: any) => (
                    <div key={r.id} className="border-b border-slate-200 pb-3 last:border-0 last:pb-0">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-xs font-bold text-slate-700 uppercase">Version {r.version}</span>
                      </div>
                      <div className="space-y-1">
                        {(r.academic_project_roster_members || []).map((m: any) => (
                          <div key={m.id} className="flex justify-between items-center">
                            <span className="text-xs text-slate-600">{m.external_users?.verified_email || m.student_id}</span>
                            <span className="text-[10px] text-slate-400 uppercase">{m.role}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Formal Evaluation</h4>
              {project.academic_project_evaluations && project.academic_project_evaluations.length > 0 ? (
                <div className="bg-indigo-50/50 rounded-lg p-5 border border-indigo-100 mb-6">
                  {project.academic_project_evaluations.map((evalRecord: any) => {
                    const isAmsVisible = evalRecord.audience === "ams" || evalRecord.audience === "both";
                    if (!isAmsVisible) {
                      return (
                        <div key={evalRecord.id} className="text-sm text-slate-500 italic">
                          A formal evaluation exists but is not shared with AMS (Audience: {evalRecord.audience}).
                        </div>
                      );
                    }
                    return (
                      <div key={evalRecord.id} className="space-y-4">
                        <div className="flex justify-between items-start">
                          <div>
                            <h5 className="font-bold text-indigo-900">{evalRecord.academic_evaluation_schemes?.name} (v{evalRecord.academic_evaluation_schemes?.version})</h5>
                            <p className="text-xs text-indigo-600/80 mt-0.5">Scheme Total: {evalRecord.academic_evaluation_schemes?.total_marks}</p>
                          </div>
                          <span className="px-2 py-1 bg-indigo-600 text-white text-[10px] font-bold uppercase rounded tracking-wider">
                            {evalRecord.status}
                          </span>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-4 text-sm bg-white p-3 rounded border border-indigo-100">
                          <div>
                            <span className="text-slate-500 block text-xs">Students Evaluated</span>
                            <span className="font-bold text-slate-700">{evalRecord.academic_student_evaluations?.length || 0}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-xs">Roster Version</span>
                            <span className="font-bold text-slate-700">v{evalRecord.roster_version}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-xs">Submitted At</span>
                            <span className="font-medium text-slate-700">{evalRecord.submitted_at ? new Date(evalRecord.submitted_at).toLocaleDateString() : "N/A"}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-xs">Audience</span>
                            <span className="font-medium text-slate-700 uppercase">{evalRecord.audience}</span>
                          </div>
                        </div>
                        <div className="pt-2 text-right">
                           <span className="text-xs text-indigo-500 font-medium">(Evaluation details available via admin export/reports)</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-6 text-slate-500 bg-slate-50 rounded-lg border border-slate-100 mb-6">
                  No formal evaluation found for this project.
                </div>
              )}

              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">AMS-Visible Progress Reports ({reports.length})</h4>
              <div className="space-y-3">
                {reports.map((report: any) => (
                  <div key={report.id} className="bg-white border border-slate-200 rounded-lg p-4 hover:border-indigo-300 transition-colors">
                    <div className="flex justify-between items-start mb-2">
                      <div className="text-sm font-bold text-slate-800">
                        {new Date(report.meeting_time).toLocaleDateString()}
                      </div>
                      <div className="text-xs font-medium bg-green-100 text-green-700 px-2 py-0.5 rounded uppercase">
                        Shared
                      </div>
                    </div>
                    <div className="text-xs text-slate-500 mb-2">
                      Shared At: {report.submitted_at ? new Date(report.submitted_at).toLocaleString() : new Date(report.created_at).toLocaleString()}
                    </div>
                    <div className="text-sm text-slate-600 line-clamp-2">
                      Report internal ID: {report.id}
                      <br/>
                      <button 
                        type="button" 
                        onClick={() => { onClose(); if (onSwitchToReports) onSwitchToReports(); else window.location.href = '/ams?tab=reports'; }}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 hover:underline"
                      >
                        View all meeting records in Shared Reports →
                      </button>
                    </div>
                  </div>
                ))}
                {reports.length === 0 && (
                  <div className="text-center py-8 text-slate-500 bg-slate-50 rounded-lg border border-slate-100">
                    No progress reports shared with AMS yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
