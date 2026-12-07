"use client";

import React, { useState, useEffect, useMemo } from "react";
import { 
  Search, 
  ArrowRight, 
  ArrowLeft, 
  ChevronDown, 
  ChevronUp, 
  Calendar, 
  Clock, 
  Users, 
  UserCheck, 
  UserX, 
  FileText, 
  Award, 
  AlertCircle, 
  CheckCircle2, 
  Share2, 
  Sparkles,
  Building2,
  Mail,
  FolderGit2
} from "lucide-react";

export function AmsSharedReportsManager({ 
  access, 
  academicCycles = [] 
}: { 
  access: any; 
  academicCycles?: any[];
}) {
  const [reports, setReports] = useState<any[]>([]);
  const [cycles, setCycles] = useState<any[]>(academicCycles);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedCycle, setSelectedCycle] = useState("");
  
  // Drill-down state: When a team is selected, show its records
  const [selectedTeamKey, setSelectedTeamKey] = useState<string | null>(null);

  // Expanded report IDs in the drill-down view (for the dropdown arrow on each record)
  const [expandedReportIds, setExpandedReportIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetchReports();
  }, [access?.institutionId]);

  useEffect(() => {
    if (academicCycles && academicCycles.length > 0) {
      setCycles(academicCycles);
    } else {
      fetchCycles();
    }
  }, [academicCycles, access?.institutionId]);

  const fetchCycles = async () => {
    try {
      const url = "/api/ams/cycles" + (access?.institutionId ? `?institution_id=${access.institutionId}` : "");
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.cycles || []);
        if (list.length > 0) setCycles(list);
      }
    } catch (e) {
      console.error("Failed to fetch cycles:", e);
    }
  };

  const fetchReports = async () => {
    setLoading(true);
    setError(null);
    try {
      const url = "/api/ams/reports" + (access?.institutionId ? `?institution_id=${access.institutionId}` : "");
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to fetch shared reports");
      const data = await res.json();
      setReports(data.reports || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const cycleOptions = useMemo(() => {
    const map = new Map<string, string>();
    cycles.forEach((c: any) => {
      if (c.id) map.set(c.id, c.name || `Cycle ${c.id.substring(0, 8)}`);
    });
    reports.forEach((r: any) => {
      const cid = r.allocation?.cycle_id;
      if (cid && !map.has(cid)) {
        map.set(cid, `Cycle ${cid.substring(0, 8)}`);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [cycles, reports]);

  // Group reports by Team / Project
  const teamGroups = useMemo(() => {
    const groupsMap = new Map<string, {
      key: string;
      project_id_code: string;
      team_name: string;
      cycle_id: string;
      cycle_name: string;
      faculty_name: string;
      faculty_id: string;
      faculty_designation: string | null;
      records: any[];
      latest_meeting: string | null;
      latest_rating: string | null;
    }>();

    reports.forEach((report: any) => {
      const projCode = (report.allocation?.project_id_code || report.allocation_id || "UNKNOWN").toUpperCase();
      const teamName = report.allocation?.team_name_snapshot || "Project Team";
      const key = projCode;

      if (!groupsMap.has(key)) {
        const cName = cycleOptions.find(c => c.id === report.allocation?.cycle_id)?.name || "Academic Cycle";
        groupsMap.set(key, {
          key,
          project_id_code: projCode,
          team_name: teamName,
          cycle_id: report.allocation?.cycle_id,
          cycle_name: cName,
          faculty_name: report.faculty_name || "Faculty",
          faculty_id: report.faculty_email || report.faculty_id || "N/A",
          faculty_designation: report.faculty_designation || null,
          records: [],
          latest_meeting: null,
          latest_rating: null,
        });
      }

      const grp = groupsMap.get(key)!;
      grp.records.push(report);
    });

    // Sort reports inside each group by meeting_time descending (latest first)
    groupsMap.forEach(grp => {
      grp.records.sort((a, b) => {
        const tA = new Date(a.meeting_time || a.submitted_at || 0).getTime();
        const tB = new Date(b.meeting_time || b.submitted_at || 0).getTime();
        return tB - tA;
      });
      grp.latest_meeting = grp.records[0]?.meeting_time || null;
      grp.latest_rating = grp.records[0]?.qualitative_rating || null;
    });

    return Array.from(groupsMap.values());
  }, [reports, cycleOptions]);

  // Filtered team groups based on search & cycle
  const filteredTeamGroups = useMemo(() => {
    return teamGroups.filter(grp => {
      if (selectedCycle && grp.cycle_id !== selectedCycle) return false;
      if (search) {
        const q = search.toLowerCase();
        const matchProj = grp.project_id_code.toLowerCase().includes(q);
        const matchTeam = grp.team_name.toLowerCase().includes(q);
        const matchFacName = grp.faculty_name.toLowerCase().includes(q);
        const matchFacId = grp.faculty_id.toLowerCase().includes(q);
        if (!matchProj && !matchTeam && !matchFacName && !matchFacId) {
          return false;
        }
      }
      return true;
    });
  }, [teamGroups, selectedCycle, search]);

  const activeTeamGroup = useMemo(() => {
    if (!selectedTeamKey) return null;
    return teamGroups.find(g => g.key === selectedTeamKey) || null;
  }, [teamGroups, selectedTeamKey]);

  const toggleExpandReport = (reportId: string) => {
    setExpandedReportIds(prev => ({
      ...prev,
      [reportId]: !prev[reportId]
    }));
  };

  const expandAllReports = () => {
    if (!activeTeamGroup) return;
    const next: Record<string, boolean> = {};
    activeTeamGroup.records.forEach(r => {
      next[r.id] = true;
    });
    setExpandedReportIds(next);
  };

  const collapseAllReports = () => {
    setExpandedReportIds({});
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-500 space-y-3">
        <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-sm font-medium">Loading shared progress reports...</p>
      </div>
    );
  }

  // Helper formatting functions
  const formatDateTime = (dateStr?: string | null) => {
    if (!dateStr) return "N/A";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", { 
        month: "short", 
        day: "numeric", 
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return dateStr;
    }
  };

  const formatDateOnly = (dateStr?: string | null) => {
    if (!dateStr) return "Not scheduled";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", { 
        month: "short", 
        day: "numeric", 
        year: "numeric"
      });
    } catch {
      return dateStr;
    }
  };

  const getRatingBadge = (rating?: string | null) => {
    if (!rating) return <span className="text-xs text-slate-400">Unrated</span>;
    const r = rating.toLowerCase();
    if (r.includes("excel") || r.includes("great")) {
      return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 capitalize">🌟 {rating}</span>;
    }
    if (r.includes("good") || r.includes("satis")) {
      return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200 capitalize">👍 {rating}</span>;
    }
    if (r.includes("need") || r.includes("poor") || r.includes("concern")) {
      return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200 capitalize">⚠️ {rating}</span>;
    }
    return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 capitalize">{rating}</span>;
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-2 sm:px-4 w-full overflow-x-hidden">
      {/* Responsive Phone / Desktop Layout Styles */}
      <style>{'\
        @media (max-width: 768px) {\
          .ams-mobile-only { display: block !important; }\
          .ams-desktop-only { display: none !important; }\
        }\
        @media (min-width: 769px) {\
          .ams-mobile-only { display: none !important; }\
          .ams-desktop-only { display: block !important; }\
        }\
      '}</style>

      {/* ----------------- TOP HEADER / BREADCRUMB ----------------- */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            {selectedTeamKey && (
              <button 
                onClick={() => setSelectedTeamKey(null)}
                className="inline-flex items-center text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg transition-colors mr-1"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                All Teams
              </button>
            )}
            <h2 className="text-2xl font-bold text-[#1a1a2e] tracking-tight">
              {selectedTeamKey ? "Team Progress Records" : "Shared Reports"}
            </h2>
          </div>
          <p className="text-sm text-[#6b6b80] mt-1">
            {selectedTeamKey 
              ? `Review all progress meeting evaluations recorded for project ${selectedTeamKey}.`
              : "View progress evaluation analytics securely shared by faculty supervisors."}
          </p>
        </div>

        {!selectedTeamKey && (
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg border border-slate-200">
              {filteredTeamGroups.length} {filteredTeamGroups.length === 1 ? "Project" : "Projects"}
            </span>
            <span className="text-xs font-semibold px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg border border-indigo-100">
              {reports.length} Total Reports
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {/* ============================================================== */}
      {/* SCENARIO A: TEAMS LIST VIEW (Show Project ID, Faculty, ->)     */}
      {/* ============================================================== */}
      {!selectedTeamKey && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input 
                type="text"
                placeholder="Search by Project ID, Team Name, or Faculty Name / ID..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <select 
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              value={selectedCycle}
              onChange={e => setSelectedCycle(e.target.value)}
            >
              <option value="">All Academic Cycles ({cycleOptions.length})</option>
              {cycleOptions.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          
          {/* MOBILE PHONE VIEW: Zero horizontal scrolling, ONLY Team ID and Records -> button */}
          <div className="ams-mobile-only divide-y divide-slate-100 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            {filteredTeamGroups.map(group => (
              <div 
                key={group.key}
                onClick={() => setSelectedTeamKey(group.key)}
                className="p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:bg-indigo-50/50 active:bg-indigo-100/60 transition-colors cursor-pointer"
              >
                {/* Team ID & Team Name */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-bold text-xs tracking-wider bg-slate-100 text-slate-900 border border-slate-200 px-2 py-0.5 rounded-md truncate">
                      {group.project_id_code}
                    </span>
                  </div>
                  <div className="font-bold text-sm text-[#1a1a2e] truncate mt-1">
                    {group.team_name}
                  </div>
                </div>

                {/* Records -> Button */}
                <div className="flex-shrink-0">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setSelectedTeamKey(group.key); }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-lg transition-all shadow-sm cursor-pointer"
                    title="View complete records"
                  >
                    <span>Records</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {filteredTeamGroups.length === 0 && (
              <div className="p-8 text-center text-slate-400">
                <FolderGit2 className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-600">No project teams found.</p>
              </div>
            )}
          </div>


          {/* DESKTOP / TABLET VIEW: Full table */}
          <div className="ams-desktop-only bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-bold">
                    <th className="p-4">Project ID & Team</th>
                    <th className="p-4">Faculty Name & ID</th>
                    <th className="p-4 text-center">Records</th>
                    <th className="p-4">Latest Meeting</th>
                    <th className="p-4">Latest Review</th>
                    <th className="p-4 text-right pr-6">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTeamGroups.map(group => {
                    return (
                      <tr 
                        key={group.key} 
                        className="hover:bg-indigo-50/40 transition-colors group cursor-pointer"
                        onClick={() => setSelectedTeamKey(group.key)}
                      >
                        {/* 1. Project ID */}
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-sm tracking-wider bg-slate-100 text-slate-900 border border-slate-200 px-2 py-0.5 rounded-md">
                              {group.project_id_code}
                            </span>
                          </div>
                          <div className="font-semibold text-sm text-[#1a1a2e] mt-1">
                            {group.team_name}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {group.cycle_name}
                          </div>
                        </td>

                        {/* 2. Faculty Name & Faculty ID */}
                        <td className="p-4">
                          <div className="font-bold text-sm text-slate-800">
                            {group.faculty_name}
                          </div>
                          <div className="text-xs text-indigo-600 font-mono flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3 text-indigo-400" />
                            {group.faculty_id}
                          </div>
                          {group.faculty_designation && (
                            <div className="text-[11px] text-slate-400">
                              {group.faculty_designation}
                            </div>
                          )}
                        </td>

                        {/* 3. Records Count */}
                        <td className="p-4 text-center">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {group.records.length} {group.records.length === 1 ? "Record" : "Records"}
                          </span>
                        </td>

                        {/* 4. Latest Meeting */}
                        <td className="p-4 text-sm text-slate-600 whitespace-nowrap">
                          {formatDateTime(group.latest_meeting)}
                        </td>

                        {/* 5. Latest Review Rating */}
                        <td className="p-4">
                          {getRatingBadge(group.latest_rating)}
                        </td>

                        {/* 6. Arrow Button -> */}
                        <td className="p-4 text-right pr-6" onClick={(e) => { e.stopPropagation(); setSelectedTeamKey(group.key); }}>
                          <button 
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setSelectedTeamKey(group.key); }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-600 hover:text-white bg-indigo-50 hover:bg-indigo-600 rounded-lg transition-all shadow-sm hover:shadow group-hover:translate-x-0.5 border border-indigo-200 hover:border-indigo-600 cursor-pointer"
                            title="View all records for this team"
                          >
                            <span>Records</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredTeamGroups.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-12 text-center text-slate-400">
                        <FolderGit2 className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                        <p className="text-sm font-medium text-slate-600">No project teams found matching your search.</p>
                        <p className="text-xs text-slate-400 mt-1">Try adjusting the cycle filter or search keywords.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* SCENARIO B: TEAM RECORDS VIEW (Showing all records of that team) */}
      {/* ============================================================== */}
      {selectedTeamKey && activeTeamGroup && (
        <div className="space-y-6">
          {/* TOP TEAM HEADER CARD (Shown ONLY ONCE at the top) */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-lg border border-slate-800">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 px-3 py-1 rounded-md">
                    TEAM ID: {activeTeamGroup.project_id_code}
                  </span>
                  <span className="text-xs bg-white/10 text-slate-200 px-3 py-1 rounded-md">
                    {activeTeamGroup.cycle_name}
                  </span>
                </div>
                <h3 className="text-2xl font-black tracking-tight text-white">
                  {activeTeamGroup.team_name}
                </h3>
                
                {/* Faculty Name and Faculty ID */}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-sm text-slate-300">
                  <div className="flex items-center gap-2">
                    <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">Faculty Name:</span>
                    <span className="font-bold text-white text-base">{activeTeamGroup.faculty_name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">Faculty ID:</span>
                    <span className="font-mono text-indigo-300 font-bold">{activeTeamGroup.faculty_id}</span>
                  </div>
                </div>
              </div>

              {/* Action buttons & Stats in Header */}
              <div className="flex flex-col sm:flex-row md:flex-col items-start sm:items-center md:items-end gap-3 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-white/10 rounded-full text-xs font-bold text-white">
                    {activeTeamGroup.records.length} {activeTeamGroup.records.length === 1 ? "Record Logged" : "Records Logged"}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={expandAllReports}
                    className="text-xs font-medium px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors border border-white/10"
                  >
                    Expand All
                  </button>
                  <button 
                    onClick={collapseAllReports}
                    className="text-xs font-medium px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors border border-white/10"
                  >
                    Collapse All
                  </button>
                  <button 
                    onClick={() => setSelectedTeamKey(null)}
                    className="text-xs font-bold px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors shadow"
                  >
                    ← Back to All Teams
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* RECORDS LIST FOR THIS TEAM */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                Meeting Records ({activeTeamGroup.records.length})
              </h4>
              <span className="text-xs text-slate-400">
                Sorted by most recent meeting
              </span>
            </div>

            {activeTeamGroup.records.map((record: any, index: number) => {
              const isExpanded = !!expandedReportIds[record.id];
              const presentCount = record.present_count ?? 0;
              const totalCount = record.total_students ?? 0;
              const attendanceDetails: any[] = record.attendance_details || [];

              return (
                <div 
                  key={record.id}
                  className="bg-white rounded-xl border border-slate-200 shadow-sm transition-all hover:border-slate-300 overflow-hidden"
                >
                  {/* CARD SUMMARY HEADER (Date & time Meeting, Next review Date, No. of student present, Review, Drop down arrow) */}
                  <div 
                    onClick={() => toggleExpandReport(record.id)}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 flex-1">
                      {/* 1. Date & time Meeting */}
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                          Date & Time Meeting
                        </span>
                        <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
                          <span>{formatDateTime(record.meeting_time)}</span>
                        </div>
                      </div>

                      {/* 2. Next review Date */}
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                          Next Review Date
                        </span>
                        <div className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                          <span>{formatDateOnly(record.next_review_date)}</span>
                        </div>
                      </div>

                      {/* 3. No. of student present */}
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                          Students Present
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {presentCount} / {totalCount} Present
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            totalCount > 0 && presentCount === totalCount
                              ? "bg-emerald-100 text-emerald-700"
                              : presentCount > 0
                              ? "bg-amber-100 text-amber-700"
                              : "bg-rose-100 text-rose-700"
                          }`}>
                            {totalCount > 0 ? `${Math.round((presentCount / totalCount) * 100)}%` : "N/A"}
                          </span>
                        </div>
                      </div>

                      {/* 4. Review */}
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                          Review Rating
                        </span>
                        <div className="flex items-center gap-2">
                          {getRatingBadge(record.qualitative_rating)}
                          <span className="text-xs text-slate-400 font-medium">
                            #{record.report_number || index + 1}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 5. Drop down arrow button */}
                    <div className="flex items-center justify-end gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                      >
                        <span>{isExpanded ? "Hide Details" : "Complete Details"}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-indigo-600" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-500" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* ============================================================== */}
                  {/* EXPANDED COMPLETE DETAILS (Shown when drop down arrow clicked)  */}
                  {/* ============================================================== */}
                  {isExpanded && (
                    <div className="border-t border-slate-200 bg-slate-50/50 p-5 sm:p-6 space-y-6 animate-fadeIn">
                      {/* Meta badges: Submitted date & time, Shared with students/academic */}
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            Submitted Date & Time:
                          </span>
                          <span className="text-xs font-bold text-slate-800">
                            {formatDateTime(record.submitted_at || record.created_at)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                            record.share_with_academic 
                              ? "bg-indigo-100 text-indigo-800 border border-indigo-200" 
                              : "bg-slate-100 text-slate-600"
                          }`}>
                            {record.share_with_academic ? "✓ Shared with Academic Admin" : "Private from Academic"}
                          </span>
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                            record.share_with_students 
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200" 
                              : "bg-slate-100 text-slate-600"
                          }`}>
                            {record.share_with_students ? "✓ Shared with Students" : "Private from Students"}
                          </span>
                        </div>
                      </div>

                      {/* Who were present (their mail & Name) */}
                      <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-2">
                            <Users className="w-4 h-4 text-indigo-600" />
                            Who Were Present (Attendance & Names)
                          </h5>
                          <span className="text-xs font-bold text-slate-500">
                            {presentCount} of {totalCount} Present
                          </span>
                        </div>

                        {attendanceDetails.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                            {attendanceDetails.map((student: any, sIdx: number) => {
                              return (
                                <div 
                                  key={student.id || sIdx}
                                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                                    student.present 
                                      ? "bg-emerald-50/50 border-emerald-200" 
                                      : "bg-slate-50 border-slate-200"
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-slate-900 truncate">
                                      {student.name}
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-500 truncate">
                                      {student.email}
                                    </div>
                                  </div>
                                  <div className="flex-shrink-0">
                                    {student.present ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                        <UserCheck className="w-3 h-3" /> Present
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                        <UserX className="w-3 h-3" /> Absent
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="p-4 bg-slate-50 rounded-lg text-xs text-slate-500 text-center">
                            No individual student attendance was recorded for this meeting.
                          </div>
                        )}
                      </div>

                      {/* Work Completed / Progress */}
                      <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
                        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-2">
                          <FileText className="w-4 h-4 text-indigo-600" />
                          Progress / Work Completed
                        </h5>
                        <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap bg-slate-50 p-4 rounded-lg border border-slate-100 font-normal">
                          {record.work_completed || "No progress notes provided."}
                        </div>
                      </div>

                      {/* Conclusion and Action Items */}
                      {record.conclusion_action_items && (
                        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
                          <h5 className="text-xs font-bold uppercase tracking-wider text-purple-700 flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-purple-600" />
                            Conclusion & Action Items
                          </h5>
                          <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap bg-purple-50/40 p-4 rounded-lg border border-purple-100 font-normal">
                            {record.conclusion_action_items}
                          </div>
                        </div>
                      )}

                      {/* Grid for Challenges, Suggestions, and Next Deliverable */}
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {record.challenges && (
                          <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                            <h5 className="text-xs font-bold uppercase tracking-wider text-rose-600 flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Challenges & Roadblocks
                            </h5>
                            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap bg-rose-50/40 p-3 rounded-lg border border-rose-100">
                              {record.challenges}
                            </p>
                          </div>
                        )}

                        {record.suggestions && (
                          <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                            <h5 className="text-xs font-bold uppercase tracking-wider text-blue-600 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              Suggestions & Guidance
                            </h5>
                            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap bg-blue-50/40 p-3 rounded-lg border border-blue-100">
                              {record.suggestions}
                            </p>
                          </div>
                        )}

                        {record.next_deliverable && (
                          <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                            <h5 className="text-xs font-bold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
                              <Award className="w-3.5 h-3.5" />
                              Next Deliverable
                            </h5>
                            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap bg-emerald-50/40 p-3 rounded-lg border border-emerald-100">
                              {record.next_deliverable}
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Attachments if any */}
                      {record.attachments && Array.isArray(record.attachments) && record.attachments.length > 0 && (
                        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                            Attachments ({record.attachments.length})
                          </h5>
                          <div className="flex flex-wrap gap-2">
                            {record.attachments.map((att: any, aIdx: number) => (
                              <a 
                                key={aIdx} 
                                href={typeof att === 'string' ? att : att.url} 
                                target="_blank" 
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-100"
                              >
                                📎 {typeof att === 'string' ? `Attachment ${aIdx + 1}` : att.name || `Attachment ${aIdx + 1}`}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
