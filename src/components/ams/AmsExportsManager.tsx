"use client";

import React, { useState } from "react";
import {
  FileSpreadsheet,
  Award,
  BookOpen,
  Users,
  Gauge,
  SlidersHorizontal,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import { CustomExportModal } from "./CustomExportModal";

interface AmsExportsManagerProps {
  access: any;
  academicCycles?: any[];
}

interface ExportPresetCard {
  id: string;
  presetName: string;
  reportType: "allocations" | "evaluations" | "progress_reports" | "faculty-capacity";
  reportTitle: string;
  title: string;
  description: string;
  category: string;
  badgeColor: string;
  icon: any;
  metaInfo: string;
}

export function AmsExportsManager({ access, academicCycles = [] }: AmsExportsManagerProps) {
  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    preset: string;
    reportType: "allocations" | "evaluations" | "progress_reports" | "faculty-capacity";
    title: string;
    badge: string;
  }>({
    isOpen: false,
    preset: "Standard Institutional Report",
    reportType: "allocations",
    title: "Project Allocations Registry",
    badge: "Standard Institutional",
  });

  const presetCards: ExportPresetCard[] = [
    {
      id: "standard-institutional",
      presetName: "Standard Institutional Report",
      reportType: "allocations",
      reportTitle: "Project Allocations Registry",
      title: "Standard Institutional Report",
      description: "Comprehensive institutional project registry grouped by academic cycle, supervisor, project, team and student records.",
      category: "Standard Institutional",
      badgeColor: "bg-blue-50 text-blue-700 border-blue-200",
      icon: FileSpreadsheet,
      metaInfo: "Cycles, Projects & Students",
    },
    {
      id: "faculty-wise-allocation",
      presetName: "Faculty-wise Allocation Report",
      reportType: "allocations",
      reportTitle: "Project Allocations Registry",
      title: "Faculty-wise Allocation Report",
      description: "View supervisors continuously with all assigned projects, teams and students grouped beneath them.",
      category: "Projects & Teams",
      badgeColor: "bg-cyan-50 text-cyan-700 border-cyan-200",
      icon: Users,
      metaInfo: "Supervisor Hierarchies",
    },
    {
      id: "evaluation-sheet",
      presetName: "Evaluation Sheet",
      reportType: "evaluations",
      reportTitle: "Formal Evaluation Results",
      title: "Evaluation Sheet",
      description: "Export submitted academic evaluations with dynamic scheme criteria and individual student grades.",
      category: "Grading & Schemes",
      badgeColor: "bg-indigo-50 text-indigo-700 border-indigo-200",
      icon: Award,
      metaInfo: "Marks & Scheme Rubrics",
    },
    {
      id: "progress-review",
      presetName: "Progress Review Report",
      reportType: "progress_reports",
      reportTitle: "Shared Progress Reports",
      title: "Progress Review Report",
      description: "Export shared faculty progress reviews, attendance, action items and review history.",
      category: "Progress & Reviews",
      badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
      icon: BookOpen,
      metaInfo: "Progress & Attendance",
    },
    {
      id: "capacity-utilization",
      presetName: "Capacity Utilization Report",
      reportType: "faculty-capacity",
      reportTitle: "Faculty Mentorship Capacity",
      title: "Capacity Utilization Report",
      description: "Analyze faculty mentorship capacity, current utilization, remaining intake and assigned projects.",
      category: "Faculty Capacity",
      badgeColor: "bg-amber-50 text-amber-700 border-amber-200",
      icon: Gauge,
      metaInfo: "Quotas & Intake Limits",
    },
    {
      id: "custom-export",
      presetName: "Custom",
      reportType: "allocations",
      reportTitle: "Project Allocations Registry",
      title: "Custom Export",
      description: "Build a fully customized report using cycles, supervisors, projects, status, domain and other filters.",
      category: "Custom Builder",
      badgeColor: "bg-purple-50 text-purple-700 border-purple-200",
      icon: SlidersHorizontal,
      metaInfo: "Configurable Filters",
    },
  ];

  const handleOpenExport = (config: {
    preset: string;
    reportType: "allocations" | "evaluations" | "progress_reports" | "faculty-capacity";
    title: string;
    badge: string;
  }) => {
    setModalState({
      isOpen: true,
      ...config,
    });
  };

  return (
    <div className="space-y-6">
      {/* Hero / Primary Export Area */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-7 shadow-xs relative overflow-hidden">
        <div className="max-w-3xl relative z-10">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200/80 text-[11px] font-semibold text-slate-700 mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Institutional Reporting &amp; Export Center
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Institutional Data Exports
          </h1>

          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Build official institutional reports for academic cycles, faculty supervision, project teams, evaluations, progress, and capacity utilization. Supports XLSX and CSV with institution-scoped security and configurable filters.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() =>
                handleOpenExport({
                  preset: "Custom",
                  reportType: "allocations",
                  title: "Project Allocations Registry",
                  badge: "Custom Export",
                })
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 active:scale-[0.98] rounded-xl transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
              <span>Create Custom Export</span>
            </button>

            <span className="text-xs text-slate-500 font-medium">
              Supported formats: <strong className="font-semibold text-slate-700">XLSX · CSV</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Quick Export Presets */}
      <div>
        <div className="flex items-center justify-between mb-3.5">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Quick Export Presets
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select a preconfigured institutional report or launch the custom builder
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {presetCards.map((card) => {
            const Icon = card.icon;

            return (
              <div
                key={card.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-md hover:border-slate-300 transition-all duration-200 flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 group-hover:bg-slate-900 group-hover:text-white transition-colors duration-200">
                      <Icon className="w-5 h-5 transition-transform duration-200 group-hover:scale-105" />
                    </div>
                    <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${card.badgeColor}`}>
                      {card.category}
                    </span>
                  </div>

                  <h3 className="font-bold text-slate-800 text-base mb-1.5 group-hover:text-slate-900">
                    {card.title}
                  </h3>

                  <p className="text-xs text-slate-500 leading-relaxed mb-4 line-clamp-2">
                    {card.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-400">
                    {card.metaInfo}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenExport({
                        preset: card.presetName,
                        reportType: card.reportType,
                        title: card.reportTitle,
                        badge: card.category,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-900 hover:text-white active:scale-[0.98] rounded-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  >
                    <span>Configure</span>
                    <ArrowRight className="w-3 h-3 text-slate-400 group-hover:text-emerald-400 transition-colors" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Secure Institutional Exports Capabilities Strip */}
      <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 sm:p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700 flex-shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <span className="font-bold text-slate-800">Secure Institutional Exports:</span>{" "}
            <span>Cycle-first hierarchy with institution-scoped access control</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">
          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
            XLSX + CSV
          </span>
          <span>·</span>
          <span>Cycle-first Grouping</span>
          <span>·</span>
          <span>Faculty &amp; Project Filtering</span>
          <span>·</span>
          <span>Dynamic Evaluation Schemes</span>
          <span>·</span>
          <span className="text-emerald-700 font-semibold">Institution-scoped Security</span>
        </div>
      </div>

      {/* Institutional Privacy & Audit Policy */}
      <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
        <div className="text-xs text-slate-600 space-y-1">
          <p className="font-bold text-slate-700">Institutional Privacy &amp; Audit Policy</p>
          <p className="leading-relaxed">
            Exports are restricted to the authenticated institution (<span className="font-semibold text-slate-800">{access?.domain || "kiit.ac.in"}</span>). 
            Internal database identifiers are never included. CSV files are protected against formula injection (RFC 4180).
          </p>
        </div>
      </div>

      {/* Custom Export Modal */}
      <CustomExportModal
        isOpen={modalState.isOpen}
        onClose={() => setModalState((prev) => ({ ...prev, isOpen: false }))}
        reportType={modalState.reportType}
        reportTitle={modalState.title}
        reportBadge={modalState.badge}
        initialPreset={modalState.preset}
        access={access}
        academicCycles={academicCycles}
      />
    </div>
  );
}
