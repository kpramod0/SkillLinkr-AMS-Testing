'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  FileSpreadsheet,
  Download,
  Filter,
  CheckCircle2,
  AlertCircle,
  Layers,
  Users,
  FolderGit2,
  SlidersHorizontal,
  ChevronRight,
  RefreshCw,
  Sparkles,
  FileCheck2,
  TableProperties,
} from 'lucide-react';

interface CustomExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportType?: 'allocations' | 'evaluations' | 'progress_reports' | 'faculty-capacity';
  reportTitle?: string;
  reportBadge?: string;
  initialPreset?: string;
  access: any;
  academicCycles?: any[];
}


const PRESET_CONFIGS: Record<
  string,
  {
    reportType: 'allocations' | 'evaluations' | 'progress_reports' | 'faculty-capacity';
    title: string;
    badge: string;
  }
> = {
  'Standard Institutional Report': {
    reportType: 'allocations',
    title: 'Project Allocations Registry',
    badge: 'Standard Institutional',
  },
  'Faculty-wise Allocation Report': {
    reportType: 'allocations',
    title: 'Project Allocations Registry',
    badge: 'Projects & Teams',
  },
  'Evaluation Sheet': {
    reportType: 'evaluations',
    title: 'Formal Evaluation Results',
    badge: 'Grading & Schemes',
  },
  'Progress Review Report': {
    reportType: 'progress_reports',
    title: 'Shared Progress Reports',
    badge: 'Progress & Reviews',
  },
  'Capacity Utilization Report': {
    reportType: 'faculty-capacity',
    title: 'Faculty Mentorship Capacity',
    badge: 'Faculty Capacity',
  },
  'Custom': {
    reportType: 'allocations',
    title: 'Custom Institutional Export',
    badge: 'Custom Export',
  },
};

export function CustomExportModal({
  isOpen,
  onClose,
  reportType = 'allocations',
  reportTitle = 'Project Allocations Registry',
  reportBadge = 'Standard Institutional',
  initialPreset = 'Standard Institutional Report',
  access,
  academicCycles = [],
}: CustomExportModalProps) {
  // Preset selector & Report Type State
  const [selectedPreset, setSelectedPreset] = useState<string>(initialPreset);
  const [currentReportType, setCurrentReportType] = useState<'allocations' | 'evaluations' | 'progress_reports' | 'faculty-capacity'>(reportType);
  const [currentReportTitle, setCurrentReportTitle] = useState<string>(reportTitle);
  const [currentReportBadge, setCurrentReportBadge] = useState<string>(reportBadge);

  // Cycle Scope
  const [cycleMode, setCycleMode] = useState<'all' | 'single' | 'selected'>('all');
  const [selectedCycleId, setSelectedCycleId] = useState<string>('');
  const [selectedCycleIds, setSelectedCycleIds] = useState<string[]>([]);
  const [moduleFilter, setModuleFilter] = useState<string>('');
  const [periodFilter, setPeriodFilter] = useState<string>('');

  // Faculty Scope
  const [facultyScope, setFacultyScope] = useState<'all' | 'single' | 'selected'>('all');
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>('');
  const [selectedFacultyIds, setSelectedFacultyIds] = useState<string[]>([]);

  // Project Scope
  const [projectScope, setProjectScope] = useState<'all' | 'selected'>('all');
  const [selectedProjectCodes, setSelectedProjectCodes] = useState<string[]>([]);

  // General Filters
  const [domainFilter, setDomainFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [projectMode, setProjectMode] = useState<'all' | 'group' | 'individual'>('all');


  // Report Specific Filters
  const [schemeId, setSchemeId] = useState<string>('');
  const [evalStatus, setEvalStatus] = useState<'submitted' | 'draft' | 'all'>('submitted');
  const [audience, setAudience] = useState<'all' | 'both' | 'academic' | 'students'>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [qualitativeRating, setQualitativeRating] = useState<string>('');
  const [progressVisibility, setProgressVisibility] = useState<'all' | 'academic' | 'both'>('all');
  const [progressStatus, setProgressStatus] = useState<'submitted' | 'draft' | 'all'>('submitted');
  const [detailLevel, setDetailLevel] = useState<'detailed' | 'compact'>('detailed');
  const [capacityStatus, setCapacityStatus] = useState<'all' | 'available' | 'full'>('all');

  // Export Format (NO PDF!)
  const [format, setFormat] = useState<'xlsx' | 'csv' | 'both'>('xlsx');

  // Options & Metadata loaded from server
  const [metaOptions, setMetaOptions] = useState<{
    cycles: any[];
    faculty: any[];
    projects: any[];
    schemes: any[];
    domains: string[];
    statuses: string[];
  }>({
    cycles: [],
    faculty: [],
    projects: [],
    schemes: [],
    domains: [],
    statuses: [],
  });

  // Dependent Module & Period options based on selected cycle scope
  const { availableModules, availablePeriods } = useMemo(() => {
    let relevant = metaOptions.cycles;
    if (cycleMode === 'single' && selectedCycleId) {
      relevant = metaOptions.cycles.filter((c: any) => c.id === selectedCycleId);
    } else if (cycleMode === 'selected' && selectedCycleIds.length > 0) {
      relevant = metaOptions.cycles.filter((c: any) => selectedCycleIds.includes(c.id));
    }
    const modSet = new Set<string>();
    const perSet = new Set<string>();
    relevant.forEach((c: any) => {
      if (c.module) modSet.add(c.module);
      if (c.period) modSet.add(c.period);
    });
    return {
      availableModules: Array.from(modSet).sort(),
      availablePeriods: Array.from(perSet).sort(),
    };
  }, [cycleMode, selectedCycleId, selectedCycleIds, metaOptions.cycles]);


  // Preview State
  const [previewStats, setPreviewStats] = useState<{
    totalCycles: number;
    totalSupervisors: number;
    totalProjects: number;
    totalStudents: number;
    totalRecords: number;
    zeroRecords: boolean;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [generating, setGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

      const fourthMetricLabel = useMemo(() => {
    if (currentReportType === 'allocations') return 'Students';
    if (currentReportType === 'evaluations') return 'Student Results';
    if (currentReportType === 'progress_reports') return 'Progress Reviews';
    if (currentReportType === 'faculty-capacity') return 'Capacity Records';
    return 'Records';
  }, [currentReportType]);

  const fourthMetricValue = useMemo(() => {
    if (!previewStats) return 0;
    if (currentReportType === 'progress_reports') return previewStats.totalRecords;
    if (currentReportType === 'faculty-capacity') return previewStats.totalRecords;
    if (currentReportType === 'evaluations') return previewStats.totalStudents;
    return previewStats.totalStudents;
  }, [currentReportType, previewStats]);

  const groupingText = useMemo(() => {
    if (currentReportType === 'allocations') return 'Grouping: Cycle \u2192 Faculty \u2192 Project \u2192 Students';
    if (currentReportType === 'evaluations') return 'Grouping: Cycle \u2192 Faculty \u2192 Project \u2192 Student Results';
    if (currentReportType === 'progress_reports') return 'Grouping: Cycle \u2192 Faculty \u2192 Project \u2192 Progress Reviews';
    if (currentReportType === 'faculty-capacity') return 'Grouping: Cycle \u2192 Faculty \u2192 Capacity / Assigned Projects';
    return 'Grouping: Cycle \u2192 Faculty \u2192 Project \u2192 Students';
  }, [currentReportType]);

  // Determine active cycle IDs for dependent query
  const effectiveCycleIds = useMemo(() => {
    if (cycleMode === 'single' && selectedCycleId) return [selectedCycleId];
    if (cycleMode === 'selected') return selectedCycleIds;
    return academicCycles.map((c) => c.id);
  }, [cycleMode, selectedCycleId, selectedCycleIds, academicCycles]);

  // Sync report state when modal opens or initialPreset changes
  useEffect(() => {
    if (isOpen) {
      const preset = initialPreset || selectedPreset || 'Standard Institutional Report';
      setSelectedPreset(preset);
      const cfg = PRESET_CONFIGS[preset];
      if (cfg && preset !== 'Custom') {
        setCurrentReportType(cfg.reportType);
        setCurrentReportTitle(cfg.title);
        setCurrentReportBadge(cfg.badge);
      } else if (preset === 'Custom') {
        const type = reportType || currentReportType || 'allocations';
        setCurrentReportType(type);
        setCurrentReportBadge('Custom Export');
        const titles: Record<string, string> = {
          allocations: 'Project Allocations Registry',
          evaluations: 'Formal Evaluation Results',
          progress_reports: 'Shared Progress Reports',
          'faculty-capacity': 'Faculty Mentorship Capacity',
        };
        setCurrentReportTitle(reportTitle || titles[type] || 'Project Allocations Registry');
      }
    }
  }, [isOpen, initialPreset, reportType, reportTitle, reportBadge]);

  // Load dependent options when cycle selection changes
  useEffect(() => {
    if (!isOpen) return;
    let isCancelled = false;

    async function loadOptions() {
      try {
        const res = await fetch('/api/ams/exports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'options',
            cycleIds: effectiveCycleIds,
            institution_id: access?.institutionId,
          }),
        });
        if (res.ok && !isCancelled) {
          const data = await res.json();
          setMetaOptions({
            cycles: data.cycles || academicCycles,
            faculty: data.faculty || [],
            projects: data.projects || [],
            schemes: data.schemes || [],
            domains: data.domains || [],
            statuses: data.statuses || ['active', 'completed'],
          });
        }
      } catch (err) {
        console.error('Failed to load export options:', err);
      }
    }

    loadOptions();
    return () => {
      isCancelled = true;
    };
  }, [isOpen, effectiveCycleIds, access?.institutionId, academicCycles]);

  // Filtered Faculty based on cycle
  const availableFaculty = useMemo(() => {
    return metaOptions.faculty;
  }, [metaOptions.faculty]);

  // Filtered Projects based on selected faculty and cycle (Dependent Filter)
  const availableProjects = useMemo(() => {
    let projs = metaOptions.projects;
    if (facultyScope === 'single' && selectedFacultyId) {
      projs = projs.filter((p) => p.facultyId === selectedFacultyId);
    } else if (facultyScope === 'selected' && selectedFacultyIds.length > 0) {
      projs = projs.filter((p) => selectedFacultyIds.includes(p.facultyId));
    }
    return projs;
  }, [metaOptions.projects, facultyScope, selectedFacultyId, selectedFacultyIds]);

  // Filter dependency reset: prune child selections when parent scope changes
  useEffect(() => {
    if (selectedFacultyId && !availableFaculty.some((f) => f.id === selectedFacultyId)) {
      setSelectedFacultyId('');
    }
    if (selectedFacultyIds.length > 0) {
      const valid = selectedFacultyIds.filter((id) => availableFaculty.some((f) => f.id === id));
      if (valid.length !== selectedFacultyIds.length) setSelectedFacultyIds(valid);
    }
    if (moduleFilter && !availableModules.includes(moduleFilter)) {
      setModuleFilter('');
    }
    if (periodFilter && !availablePeriods.includes(periodFilter)) {
      setPeriodFilter('');
    }
  }, [availableFaculty, availableModules, availablePeriods, selectedFacultyId, selectedFacultyIds, moduleFilter, periodFilter]);

  useEffect(() => {
    if (selectedProjectCodes.length > 0) {
      const valid = selectedProjectCodes.filter((code) => availableProjects.some((p) => p.code === code));
      if (valid.length !== selectedProjectCodes.length) setSelectedProjectCodes(valid);
    }
  }, [availableProjects, selectedProjectCodes]);

  // Build current filter payload
  const currentFilters = useMemo(() => {
    const facultyIds =
      facultyScope === 'single' && selectedFacultyId
        ? [selectedFacultyId]
        : facultyScope === 'selected'
        ? selectedFacultyIds
        : undefined;

    const projectCodes =
      projectScope === 'selected' && selectedProjectCodes.length > 0
        ? selectedProjectCodes
        : undefined;

    return {
      type: currentReportType,
      format,
      cycleMode,
      cycleIds: effectiveCycleIds,
      moduleName: moduleFilter || undefined,
      periodName: periodFilter || undefined,
      facultyIds,
      projectCodes,
      domain: domainFilter || undefined,
      status: statusFilter,
      projectMode,
      schemeId: schemeId || undefined,
      evalStatus,
      audience,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      qualitativeRating: qualitativeRating || undefined,
      visibility: progressVisibility,
      progressStatus,
      detailLevel,
      capacityStatus,
      presetName: selectedPreset,
      institution_id: access?.institutionId,
    };
  }, [
    reportType,
    format,
    cycleMode,
    effectiveCycleIds,
    moduleFilter,
    periodFilter,
    facultyScope,
    selectedFacultyId,
    selectedFacultyIds,
    projectScope,
    selectedProjectCodes,
    domainFilter,
    statusFilter,
    projectMode,
    schemeId,
    evalStatus,
    audience,
    dateFrom,
    dateTo,
    qualitativeRating,
    progressVisibility,
    progressStatus,
    detailLevel,
    capacityStatus,
    selectedPreset,
    access?.institutionId,
  ]);

  // Fetch Live Preview Counts
  useEffect(() => {
    if (!isOpen) return;
    let isCancelled = false;
    setLoadingPreview(true);
    setErrorMessage(null);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/ams/exports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'preview',
            ...currentFilters,
          }),
        });

        if (res.ok && !isCancelled) {
          const data = await res.json();
          setPreviewStats({
            totalCycles: data.stats?.totalCycles || 0,
            totalSupervisors: data.stats?.totalSupervisors || 0,
            totalProjects: data.stats?.totalProjects || 0,
            totalStudents: data.stats?.totalStudents || 0,
            totalRecords: data.stats?.totalRecords || 0,
            zeroRecords: data.zeroRecords || data.stats?.totalRecords === 0,
          });
        }
      } catch (err) {
        console.error('Preview fetch error:', err);
      } finally {
        if (!isCancelled) setLoadingPreview(false);
      }
    }, 250);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, currentFilters]);

  // Apply Presets & synchronize report type and modal title
  const applyPreset = (presetName: string) => {
    setSelectedPreset(presetName);
    const cfg = PRESET_CONFIGS[presetName];
    if (cfg && presetName !== 'Custom') {
      setCurrentReportType(cfg.reportType);
      setCurrentReportTitle(cfg.title);
      setCurrentReportBadge(cfg.badge);
    } else if (presetName === 'Custom') {
      setCurrentReportBadge('Custom Export');
    }

    if (presetName === 'Standard Institutional Report') {
      setCycleMode('all');
      setFacultyScope('all');
      setProjectScope('all');
      setFormat('xlsx');
      setStatusFilter('all');
      setProjectMode('all');
      setDomainFilter('');
      setEvalStatus('all');
      setCapacityStatus('all');
    } else if (presetName === 'Faculty-wise Allocation Report') {
      setCycleMode('all');
      setFacultyScope('all');
      setProjectScope('all');
      setFormat('xlsx');
      setStatusFilter('active');
      setEvalStatus('all');
      setCapacityStatus('all');
    } else if (presetName === 'Evaluation Sheet') {
      setFormat('xlsx');
      setEvalStatus('submitted');
      setStatusFilter('all');
      setCapacityStatus('all');
    } else if (presetName === 'Progress Review Report') {
      setFormat('xlsx');
      setAudience('all');
      setEvalStatus('all');
      setCapacityStatus('all');
    } else if (presetName === 'Capacity Utilization Report') {
      setFormat('xlsx');
      setCapacityStatus('all');
      setEvalStatus('all');
      setStatusFilter('all');
    }
  };

  // Switch report type when in Custom mode and clear incompatible filters
  const handleSelectCustomReportType = (
    type: 'allocations' | 'evaluations' | 'progress_reports' | 'faculty-capacity',
    title: string,
    badge: string
  ) => {
    setCurrentReportType(type);
    setCurrentReportTitle(title);
    setCurrentReportBadge(badge);

    // Clear report-specific filters
    setSchemeId('');
    setEvalStatus('submitted');
    setAudience('all');
    setQualitativeRating('');
    setProgressVisibility('all');
    setProgressStatus('submitted');
    setDetailLevel('detailed');
    setDateFrom('');
    setDateTo('');
    setCapacityStatus('all');
  };

  // Clear All Filters
  const handleClearAll = () => {
    setSelectedPreset('Custom');
    setCurrentReportBadge('Custom Export');
    setCycleMode('all');
    setSelectedCycleId('');
    setSelectedCycleIds([]);
    setModuleFilter('');
    setPeriodFilter('');
    setFacultyScope('all');
    setSelectedFacultyId('');
    setSelectedFacultyIds([]);
    setProjectScope('all');
    setSelectedProjectCodes([]);
    setDomainFilter('');
    setStatusFilter('all');
    setProjectMode('all');
    setSchemeId('');
    setEvalStatus('all');
    setAudience('all');
    setDateFrom('');
    setDateTo('');
    setQualitativeRating('');
    setCapacityStatus('all');
  };

  // Visible Filter Chips (Guaranteed ZERO UUIDs)
  const activeChips = useMemo(() => {
    const chips: { id: string; label: string; onRemove: () => void }[] = [];

    if (cycleMode === 'single' && selectedCycleId) {
      const c = metaOptions.cycles.find((cy) => cy.id === selectedCycleId);
      chips.push({
        id: 'cycle',
        label: 'Cycle: ' + (c?.name || 'Single Cycle'),
        onRemove: () => setCycleMode('all'),
      });
    } else if (cycleMode === 'selected' && selectedCycleIds.length > 0) {
      chips.push({
        id: 'cycle-multi',
        label: 'Cycles: ' + selectedCycleIds.length + ' Selected',
        onRemove: () => setCycleMode('all'),
      });
    }

    if (moduleFilter) {
      chips.push({
        id: 'module',
        label: 'Module: ' + moduleFilter,
        onRemove: () => setModuleFilter(''),
      });
    }

    if (periodFilter) {
      chips.push({
        id: 'period',
        label: 'Period: ' + periodFilter,
        onRemove: () => setPeriodFilter(''),
      });
    }

    if (facultyScope === 'single' && selectedFacultyId) {
      const f = metaOptions.faculty.find((fac) => fac.id === selectedFacultyId);
      chips.push({
        id: 'faculty',
        label: 'Faculty: ' + (f?.name || 'Selected Faculty'),
        onRemove: () => setFacultyScope('all'),
      });
    } else if (facultyScope === 'selected' && selectedFacultyIds.length > 0) {
      chips.push({
        id: 'faculty-multi',
        label: 'Faculty: ' + selectedFacultyIds.length + ' Selected',
        onRemove: () => setFacultyScope('all'),
      });
    }

    if (projectScope === 'selected' && selectedProjectCodes.length > 0) {
      chips.push({
        id: 'projects',
        label: 'Projects: ' + selectedProjectCodes.length + ' Selected',
        onRemove: () => setProjectScope('all'),
      });
    }

    if (statusFilter && statusFilter !== 'all') {
      chips.push({
        id: 'status',
        label: 'Status: ' + statusFilter,
        onRemove: () => setStatusFilter('all'),
      });
    }

    if (projectMode && projectMode !== 'all') {
      chips.push({
        id: 'mode',
        label: 'Mode: ' + (projectMode === 'group' ? 'Group' : 'Individual'),
        onRemove: () => setProjectMode('all'),
      });
    }

    if (domainFilter) {
      chips.push({
        id: 'domain',
        label: 'Domain: ' + domainFilter,
        onRemove: () => setDomainFilter(''),
      });
    }

    if (currentReportType === 'evaluations' && evalStatus && evalStatus !== 'all') {
      chips.push({
        id: 'evalStatus',
        label: 'Evaluation: ' + (evalStatus === 'submitted' ? 'Final' : 'Draft'),
        onRemove: () => setEvalStatus('all'),
      });
    }

    if (currentReportType === 'evaluations' && audience && audience !== 'all') {
      chips.push({
        id: 'audience',
        label: 'Audience: ' + audience,
        onRemove: () => setAudience('all'),
      });
    }

    if (currentReportType === 'progress_reports' && progressStatus && progressStatus !== 'all') {
      chips.push({
        id: 'progressStatus',
        label: 'Report: ' + (progressStatus === 'submitted' ? 'Submitted' : 'Draft'),
        onRemove: () => setProgressStatus('all'),
      });
    }

    if (currentReportType === 'progress_reports' && progressVisibility && progressVisibility !== 'all') {
      chips.push({
        id: 'progressVisibility',
        label: 'Visibility: ' + (progressVisibility === 'both' ? 'Both' : 'Academic'),
        onRemove: () => setProgressVisibility('all'),
      });
    }

    if (currentReportType === 'progress_reports' && qualitativeRating) {
      chips.push({
        id: 'rating',
        label: 'Rating: ' + qualitativeRating,
        onRemove: () => setQualitativeRating(''),
      });
    }

    if (currentReportType === 'progress_reports' && detailLevel === 'compact') {
      chips.push({
        id: 'detailLevel',
        label: 'Format: Compact',
        onRemove: () => setDetailLevel('detailed'),
      });
    }

    if (currentReportType === 'faculty-capacity' && capacityStatus && capacityStatus !== 'all') {
      chips.push({
        id: 'capacityStatus',
        label: 'Capacity: ' + (capacityStatus === 'available' ? 'Available' : 'Full'),
        onRemove: () => setCapacityStatus('all'),
      });
    }

    return chips;
  }, [
    cycleMode,
    selectedCycleId,
    selectedCycleIds,
    metaOptions.cycles,
    metaOptions.faculty,
    moduleFilter,
    periodFilter,
    facultyScope,
    selectedFacultyId,
    selectedFacultyIds,
    projectScope,
    selectedProjectCodes,
    statusFilter,
    projectMode,
    domainFilter,
    evalStatus,
    audience,
    progressStatus,
    progressVisibility,
    qualitativeRating,
    detailLevel,
    capacityStatus,
    currentReportType,
  ]);
  // Handle Export Generation
  const handleGenerate = async () => {
    setGenerating(true);
    setErrorMessage(null);
    try {
      if (format === "both") {
        const res = await fetch("/api/ams/exports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(currentFilters),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Failed to generate export");
        }

        const data = await res.json();
        const filenameBase = data.filenameBase || "SkillLinkr_Export";

        // Download XLSX
        const xlsxBlob = new Blob(
          [Uint8Array.from(atob(data.xlsxBase64), (c) => c.charCodeAt(0))],
          { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
        );
        const xlsxUrl = URL.createObjectURL(xlsxBlob);
        const xlsxLink = document.createElement("a");
        xlsxLink.href = xlsxUrl;
        xlsxLink.download = `${filenameBase}.xlsx`;
        document.body.appendChild(xlsxLink);
        xlsxLink.click();
        document.body.removeChild(xlsxLink);

        // Download CSV
        setTimeout(() => {
          const csvBlob = new Blob([data.csvContent], { type: "text/csv;charset=utf-8;" });
          const csvUrl = URL.createObjectURL(csvBlob);
          const csvLink = document.createElement("a");
          csvLink.href = csvUrl;
          csvLink.download = `${filenameBase}.csv`;
          document.body.appendChild(csvLink);
          csvLink.click();
          document.body.removeChild(csvLink);
        }, 300);

        setTimeout(() => {
          setGenerating(false);
          onClose();
        }, 800);
        return;
      }

      // Single file download (XLSX or CSV)
      const res = await fetch("/api/ams/exports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(currentFilters),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to generate institutional export");
      }

      const contentDisposition = res.headers.get("content-disposition");
      let filename = `SkillLinkr_Report_${Date.now()}.${format}`;
      if (contentDisposition && contentDisposition.includes("filename=")) {
        const match = contentDisposition.match(/filename="?([^"]+)"?/);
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

      setTimeout(() => {
        setGenerating(false);
        onClose();
      }, 500);
    } catch (err: any) {
      console.error("Export generation failed:", err);
      setErrorMessage(err.message || "Failed to generate export file.");
      setGenerating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 text-lg">Custom Institutional Export</h3>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                  {currentReportBadge}
                </span>
              </div>
              <p className="text-xs text-slate-500">{currentReportTitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Custom Mode: Report Type Selector (ONLY shown in Custom Export mode) */}
          {selectedPreset === "Custom" && (
            <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200 space-y-2.5 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  Select Report Type
                </label>
                <span className="text-[11px] text-slate-400 font-medium">Custom Configuration</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: "allocations", label: "Project Allocations", title: "Project Allocations Registry", badge: "Projects & Teams" },
                  { id: "evaluations", label: "Formal Evaluations", title: "Formal Evaluation Results", badge: "Grading & Schemes" },
                  { id: "progress_reports", label: "Progress Reports", title: "Shared Progress Reports", badge: "Progress & Reviews" },
                  { id: "faculty-capacity", label: "Faculty Capacity", title: "Faculty Mentorship Capacity", badge: "Faculty Capacity" },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectCustomReportType(item.id as any, item.title, item.badge)}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg border text-center transition-all cursor-pointer ${
                      currentReportType === item.id
                        ? "bg-slate-900 border-slate-900 text-white shadow-xs"
                        : "bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Section 1: Academic Cycle Scope */}
          <div className="p-4 bg-slate-50/50 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-600" /> Academic Cycle Scope
              </label>
              <span className="text-[11px] text-slate-400 font-medium">Outermost Group</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                cycleMode === "all" ? "bg-white border-blue-600 ring-2 ring-blue-500/20 text-blue-900 shadow-sm" : "bg-white/80 border-slate-200 text-slate-700 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="cycleMode"
                  checked={cycleMode === "all"}
                  onChange={() => setCycleMode("all")}
                  className="accent-blue-600"
                />
                All Cycles ({metaOptions.cycles.length})
              </label>

              <label className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                cycleMode === "single" ? "bg-white border-blue-600 ring-2 ring-blue-500/20 text-blue-900 shadow-sm" : "bg-white/80 border-slate-200 text-slate-700 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="cycleMode"
                  checked={cycleMode === "single"}
                  onChange={() => setCycleMode("single")}
                  className="accent-blue-600"
                />
                Single Cycle
              </label>

              <label className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                cycleMode === "selected" ? "bg-white border-blue-600 ring-2 ring-blue-500/20 text-blue-900 shadow-sm" : "bg-white/80 border-slate-200 text-slate-700 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="cycleMode"
                  checked={cycleMode === "selected"}
                  onChange={() => setCycleMode("selected")}
                  className="accent-blue-600"
                />
                Selected Cycles
              </label>
            </div>

            {/* Single Cycle Dropdown */}
            {cycleMode === "single" && (
              <div className="pt-2">
                <select
                  className="w-full text-xs border border-slate-300 rounded-lg p-2.5 bg-white font-medium text-slate-800 shadow-xs focus:ring-2 focus:ring-blue-500/20"
                  value={selectedCycleId}
                  onChange={(e) => setSelectedCycleId(e.target.value)}
                >
                  <option value="">Select Academic Cycle...</option>
                  {metaOptions.cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.period ? `(${c.period})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Selected Cycles Multi-check */}
            {cycleMode === "selected" && (
              <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 bg-white rounded-lg border border-slate-200">
                {metaOptions.cycles.map((c) => {
                  const checked = selectedCycleIds.includes(c.id);
                  return (
                    <label key={c.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          if (checked) setSelectedCycleIds(selectedCycleIds.filter((id) => id !== c.id));
                          else setSelectedCycleIds([...selectedCycleIds, c.id]);
                        }}
                        className="rounded accent-blue-600"
                      />
                      <span>{c.name}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {/* Module & Period canonical dropdown selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Academic Module</label>
                <select
                  value={moduleFilter}
                  onChange={(e) => setModuleFilter(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="">All Academic Modules</option>
                  {availableModules.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Academic Period</label>
                <select
                  value={periodFilter}
                  onChange={(e) => setPeriodFilter(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="">All Academic Periods</option>
                  {availablePeriods.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          {/* Section 2: Supervisor / Faculty Scope */}
          <div className="p-4 bg-slate-50/50 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-amber-600" /> Supervisor Scope
              </label>
              <span className="text-[11px] text-slate-400 font-medium">Inside Cycle Group</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                facultyScope === "all" ? "bg-white border-amber-500 ring-2 ring-amber-500/20 text-amber-900 shadow-sm" : "bg-white/80 border-slate-200 text-slate-700 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="facultyScope"
                  checked={facultyScope === "all"}
                  onChange={() => setFacultyScope("all")}
                  className="accent-amber-600"
                />
                All Supervisors
              </label>

              <label className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                facultyScope === "single" ? "bg-white border-amber-500 ring-2 ring-amber-500/20 text-amber-900 shadow-sm" : "bg-white/80 border-slate-200 text-slate-700 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="facultyScope"
                  checked={facultyScope === "single"}
                  onChange={() => setFacultyScope("single")}
                  className="accent-amber-600"
                />
                Single Supervisor
              </label>

              <label className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                facultyScope === "selected" ? "bg-white border-amber-500 ring-2 ring-amber-500/20 text-amber-900 shadow-sm" : "bg-white/80 border-slate-200 text-slate-700 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="facultyScope"
                  checked={facultyScope === "selected"}
                  onChange={() => setFacultyScope("selected")}
                  className="accent-amber-600"
                />
                Selected Supervisors
              </label>
            </div>

            {/* Single Faculty Dropdown */}
            {facultyScope === "single" && (
              <div className="pt-2">
                <select
                  className="w-full text-xs border border-slate-300 rounded-lg p-2.5 bg-white font-medium text-slate-800 shadow-xs focus:ring-2 focus:ring-amber-500/20"
                  value={selectedFacultyId}
                  onChange={(e) => setSelectedFacultyId(e.target.value)}
                >
                  <option value="">Select Supervisor...</option>
                  {availableFaculty.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.email})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Selected Faculty Multi-check */}
            {facultyScope === "selected" && (
              <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 bg-white rounded-lg border border-slate-200">
                {availableFaculty.map((f) => {
                  const checked = selectedFacultyIds.includes(f.id);
                  return (
                    <label key={f.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          if (checked) setSelectedFacultyIds(selectedFacultyIds.filter((id) => id !== f.id));
                          else setSelectedFacultyIds([...selectedFacultyIds, f.id]);
                        }}
                        className="rounded accent-amber-600"
                      />
                      <span>{f.name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 3: Project / Team Scope */}
          <div className="p-4 bg-slate-50/50 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <FolderGit2 className="w-3.5 h-3.5 text-emerald-600" /> Project / Team Scope
              </label>
              <span className="text-[11px] text-slate-400 font-medium">Inside Faculty Group</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                projectScope === "all" ? "bg-white border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-900 shadow-sm" : "bg-white/80 border-slate-200 text-slate-700 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="projectScope"
                  checked={projectScope === "all"}
                  onChange={() => setProjectScope("all")}
                  className="accent-emerald-600"
                />
                All Matching Projects ({availableProjects.length})
              </label>

              <label className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                projectScope === "selected" ? "bg-white border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-900 shadow-sm" : "bg-white/80 border-slate-200 text-slate-700 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="projectScope"
                  checked={projectScope === "selected"}
                  onChange={() => setProjectScope("selected")}
                  className="accent-emerald-600"
                />
                Selected Projects / Teams
              </label>
            </div>

            {projectScope === "selected" && (
              <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 bg-white rounded-lg border border-slate-200">
                {availableProjects.length === 0 ? (
                  <p className="text-xs text-slate-400 col-span-2 py-2 text-center">No projects in selected scope</p>
                ) : (
                  availableProjects.map((p) => {
                    const checked = selectedProjectCodes.includes(p.code);
                    return (
                      <label key={p.code} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            if (checked) setSelectedProjectCodes(selectedProjectCodes.filter((code) => code !== p.code));
                            else setSelectedProjectCodes([...selectedProjectCodes, p.code]);
                          }}
                          className="rounded accent-emerald-600"
                        />
                        <span className="font-semibold text-slate-900">{p.code}</span>
                        <span className="text-slate-500 truncate">- {p.name}</span>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Section 4: Domain, Status & Project Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Academic Domain</label>
              <select
                className="w-full text-xs border border-slate-300 rounded-lg p-2.5 bg-white text-slate-800"
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value)}
              >
                <option value="">All Domains</option>
                {metaOptions.domains.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Lifecycle Status</label>
              <select
                className="w-full text-xs border border-slate-300 rounded-lg p-2.5 bg-white text-slate-800"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="submitted">Submitted</option>
                <option value="pending">Pending</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Project Mode</label>
              <select
                className="w-full text-xs border border-slate-300 rounded-lg p-2.5 bg-white text-slate-800"
                value={projectMode}
                onChange={(e) => setProjectMode(e.target.value as any)}
              >
                <option value="all">All Modes (Group & Individual)</option>
                <option value="group">Group Projects Only</option>
                <option value="individual">Individual Projects Only</option>
              </select>
            </div>
          </div>

          {/* Section 5: Report-Specific Filters */}
          {currentReportType === "evaluations" && (
            <div className="p-4 bg-indigo-50/50 rounded-xl border border-indigo-200/60 space-y-3">
              <label className="text-xs font-bold text-indigo-900 uppercase tracking-wider block">
                Evaluation Specific Filters
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Evaluation Scheme</label>
                  <select
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={schemeId}
                    onChange={(e) => setSchemeId(e.target.value)}
                  >
                    <option value="">All Applicable Schemes</option>
                    {metaOptions.schemes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.totalMarks} Marks)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Evaluation Status</label>
                  <select
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={evalStatus}
                    onChange={(e) => setEvalStatus(e.target.value as any)}
                  >
                    <option value="submitted">Final (Submitted Evaluations)</option>
                    <option value="draft">Draft (Private Faculty Drafts)</option>
                    <option value="all">All Evaluations (Final & Draft)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Audience Scope</label>
                  <select
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as any)}
                  >
                    <option value="all">All Audiences</option>
                    <option value="both">Both Academic & Students</option>
                    <option value="academic">Academic Administration</option>
                    <option value="students">Students Only</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {currentReportType === "progress_reports" && (
            <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-200/60 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-emerald-900 uppercase tracking-wider block">
                  Progress Report Filters
                </label>
                <span className="text-[11px] text-emerald-700 font-medium">Shared with Academic Admin</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Qualitative Rating</label>
                  <select
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={qualitativeRating}
                    onChange={(e) => setQualitativeRating(e.target.value)}
                  >
                    <option value="">All Ratings</option>
                    <option value="Outstanding">Outstanding</option>
                    <option value="Satisfactory">Satisfactory</option>
                    <option value="Needs Improvement">Needs Improvement</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Visibility / Audience</label>
                  <select
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={progressVisibility}
                    onChange={(e) => setProgressVisibility(e.target.value as any)}
                  >
                    <option value="all">All Shared (Admin Scope)</option>
                    <option value="academic">Academic Administration Only</option>
                    <option value="both">Both (Academic & Students)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Report Status</label>
                  <select
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={progressStatus}
                    onChange={(e) => setProgressStatus(e.target.value as any)}
                  >
                    <option value="submitted">Submitted (Official)</option>
                    <option value="draft">Draft (Private Drafts)</option>
                    <option value="all">All (Submitted & Draft)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Meeting Date From</label>
                  <input
                    type="date"
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Meeting Date To</label>
                  <input
                    type="date"
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Detail Level</label>
                  <div className="flex items-center gap-3 pt-1.5">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="detailLevel"
                        checked={detailLevel === "detailed"}
                        onChange={() => setDetailLevel("detailed")}
                        className="accent-slate-900"
                      />
                      <span className="font-medium">Detailed</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="detailLevel"
                        checked={detailLevel === "compact"}
                        onChange={() => setDetailLevel("compact")}
                        className="accent-slate-900"
                      />
                      <span className="font-medium">Compact</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {currentReportType === "faculty-capacity" && (
            <div className="p-4 bg-amber-50/50 rounded-xl border border-amber-200/60 space-y-3">
              <label className="text-xs font-bold text-amber-900 uppercase tracking-wider block">
                Mentorship Capacity Filters
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Capacity Status</label>
                  <select
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-800"
                    value={capacityStatus}
                    onChange={(e) => setCapacityStatus(e.target.value as any)}
                  >
                    <option value="all">All Supervisors (Available & Full)</option>
                    <option value="available">Available Quota Only</option>
                    <option value="full">Full / At Max Quota</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Section 6: Export Format (NO PDF!) */}
          <div className="p-4 bg-slate-50/50 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <TableProperties className="w-3.5 h-3.5 text-slate-700" /> Export Format
              </label>
              <span className="text-[11px] text-slate-400 font-medium">Spreadsheet Outputs Only</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className={`flex items-start gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                format === "xlsx" ? "bg-white border-slate-900 ring-2 ring-slate-900/10 shadow-sm" : "bg-white/80 border-slate-200 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="format"
                  checked={format === "xlsx"}
                  onChange={() => setFormat("xlsx")}
                  className="accent-slate-900 mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Formatted Sheet / XLSX</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Sheet 1: Formatted + Sheet 2: Raw Data</div>
                </div>
              </label>

              <label className={`flex items-start gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                format === "csv" ? "bg-white border-slate-900 ring-2 ring-slate-900/10 shadow-sm" : "bg-white/80 border-slate-200 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="format"
                  checked={format === "csv"}
                  onChange={() => setFormat("csv")}
                  className="accent-slate-900 mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Raw CSV</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Flat data, UTF-8 BOM, Sanitized</div>
                </div>
              </label>

              <label className={`flex items-start gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                format === "both" ? "bg-white border-slate-900 ring-2 ring-slate-900/10 shadow-sm" : "bg-white/80 border-slate-200 hover:border-slate-300"
              }`}>
                <input
                  type="radio"
                  name="format"
                  checked={format === "both"}
                  onChange={() => setFormat("both")}
                  className="accent-slate-900 mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Both (XLSX & CSV)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Generates and downloads both files</div>
                </div>
              </label>
            </div>
          </div>

          {/* Section 7: Live Preview Card */}
          <div className="p-4 bg-slate-900 text-white rounded-xl shadow-inner">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-400" /> Live Export Preview
              </span>
              <span className="text-[11px] text-slate-400">{groupingText}</span>
            </div>

            {loadingPreview ? (
              <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                <span>Calculating matching records...</span>
              </div>
            ) : previewStats?.zeroRecords ? (
              <div className="flex items-center gap-2 p-2.5 bg-rose-950/60 border border-rose-800/80 rounded-lg text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>No records match the selected filters. Please adjust scope or filters.</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/60">
                  <div className="text-xl font-extrabold text-blue-400">{previewStats?.totalCycles ?? 0}</div>
                  <div className="text-[11px] text-slate-400 uppercase font-semibold mt-0.5">Cycles</div>
                </div>
                <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/60">
                  <div className="text-xl font-extrabold text-amber-400">{previewStats?.totalSupervisors ?? 0}</div>
                  <div className="text-[11px] text-slate-400 uppercase font-semibold mt-0.5">Supervisors</div>
                </div>
                <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/60">
                  <div className="text-xl font-extrabold text-emerald-400">{previewStats?.totalProjects ?? 0}</div>
                  <div className="text-[11px] text-slate-400 uppercase font-semibold mt-0.5">Projects</div>
                </div>
                <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/60">
                  <div className="text-xl font-extrabold text-indigo-400">{fourthMetricValue}</div>
                  <div className="text-[11px] text-slate-400 uppercase font-semibold mt-0.5">{fourthMetricLabel}</div>
                </div>
              </div>
            )}
          </div>

          {/* Error message */}
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={generating || previewStats?.zeroRecords || loadingPreview}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 active:scale-[0.98] rounded-xl transition-all shadow-md disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
          >
            {generating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                <span>Generating Institutional Export...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-emerald-400" />
                <span>Generate Export</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
