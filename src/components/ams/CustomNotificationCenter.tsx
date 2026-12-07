"use client";

import React, { useState, useEffect } from "react";
import { 
  Bell, Mail, Send, History, CheckCircle2, AlertTriangle, 
  Users, RefreshCw, Eye, Sparkles, Filter, ExternalLink, Shield
} from "lucide-react";

interface CustomNotificationCenterProps {
  access: {
    isSuperAdmin: boolean;
    isAdmin: boolean;
    isBranchAdmin?: boolean;
    institutionId: string | null;
    institutionName?: string | null;
    branchScopeProgramId?: string | null;
    domain: string | null;
  };
}

export function CustomNotificationCenter({ access }: CustomNotificationCenterProps) {
  const [activeTab, setActiveTab] = useState<"compose" | "history" | "status">("compose");

  // Form State
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<"NORMAL" | "IMPORTANT" | "URGENT">("NORMAL");
  const [channelMain, setChannelMain] = useState(true);
  const [channelEmail, setChannelEmail] = useState(true);
  const [destinationType, setDestinationType] = useState("ACADEMIC_DASHBOARD");
  const [destinationRef, setDestinationRef] = useState("");

  // Targeting Filter
  const [targetUniversities, setTargetUniversities] = useState<"ALL" | "SELECTED" | "ONE">("ONE");
  const [selectedInstitutionId, setSelectedInstitutionId] = useState(access.institutionId || "");
  const [branchId, setBranchId] = useState(access.branchScopeProgramId || "");
  const [cycleId, setCycleId] = useState("");
  const [userType, setUserType] = useState<"all" | "students" | "faculty">("all");
  const [cohort, setCohort] = useState<"all" | "with_supervisor" | "without_supervisor" | "with_project" | "without_project">("all");

  // Preview & Dispatch State
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<{ totalRecipients: number; sampleRendered?: { title: string; body: string } } | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [showLargeSendModal, setShowLargeSendModal] = useState(false);

  // History State
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedCampaign, setSelectedCampaign] = useState<any | null>(null);

  // Status & Test Email
  const [readiness, setReadiness] = useState<any | null>(null);
  const [testEmailSending, setTestEmailSending] = useState(false);

  useEffect(() => {
    if (activeTab === "history") {
      fetchHistory();
    } else if (activeTab === "status") {
      fetchReadiness();
    }
  }, [activeTab]);

  const insertPlaceholder = (ph: string) => {
    setBody(prev => prev + ` {{${ph}}}`);
  };

  const getFilterPayload = () => ({
    targetUniversities: access.isSuperAdmin ? targetUniversities : "ONE",
    institutionId: access.isSuperAdmin ? (selectedInstitutionId || null) : access.institutionId,
    branchId: access.isBranchAdmin ? access.branchScopeProgramId : (branchId || null),
    cycleId: cycleId || null,
    userType,
    cohort
  });

  const handlePreview = async () => {
    if (!title.trim() || !body.trim()) {
      setFeedback({ type: "error", message: "Please enter both Title and Body before previewing audience." });
      return;
    }
    setPreviewLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/ams/notifications/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audienceFilter: getFilterPayload(),
          title,
          bodyText: body
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to preview audience");
      setPreviewData(data);
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
      setPreviewData(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleInitiateSend = async () => {
    if (!title.trim() || !body.trim()) {
      setFeedback({ type: "error", message: "Title and message body are required." });
      return;
    }
    if (!channelMain && !channelEmail) {
      setFeedback({ type: "error", message: "Please select at least one delivery channel (In-App or Email)." });
      return;
    }

    if (!previewData) {
      await handlePreview();
    }

    if (previewData && previewData.totalRecipients >= 50) {
      setShowLargeSendModal(true);
      return;
    }

    await executeSend();
  };

  const executeSend = async () => {
    setShowLargeSendModal(false);
    setSending(true);
    setFeedback(null);

    const channels: string[] = [];
    if (channelMain) channels.push("MAIN_NOTIFICATION");
    if (channelEmail) channels.push("EMAIL");

    try {
      const res = await fetch("/api/ams/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          priority,
          channels,
          deepLinkType: destinationType,
          deepLinkRef: destinationRef || undefined,
          audienceFilter: getFilterPayload()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to dispatch notification campaign");
      setFeedback({ type: "success", message: `Campaign successfully queued and dispatched to ${data.totalRecipients} recipients!` });
      setTitle("");
      setBody("");
      setPreviewData(null);
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setSending(false);
    }
  };

  const fetchHistory = async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/ams/notifications/history");
      const data = await res.json();
      if (res.ok) setCampaigns(data.campaigns || []);
    } catch (err) {
      console.error(err);
    } finally {
      setHistoryLoading(false);
    }
  };

  const fetchReadiness = async () => {
    try {
      const res = await fetch("/api/ams/notifications/readiness");
      const data = await res.json();
      if (res.ok) setReadiness(data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleTestEmail = async () => {
    setTestEmailSending(true);
    try {
      const res = await fetch("/api/ams/notifications/test-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
      const data = await res.json();
      if (res.ok && data.success) {
        setFeedback({ type: "success", message: `Test email successfully dispatched via ${data.provider} (Message ID: ${data.messageId || 'Captured'})` });
        fetchReadiness();
      } else {
        setFeedback({ type: "error", message: data.error || "Failed to send test email" });
      }
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setTestEmailSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-indigo-600" />
            Unified Notification & Campaign Center
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Authoritative academic messaging, multi-channel push, and transactional delivery control plane.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start">
          <button
            onClick={() => setActiveTab("compose")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "compose" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Compose Campaign
          </button>
          <button
            onClick={() => setActiveTab("history")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "history" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Campaign History
          </button>
          <button
            onClick={() => setActiveTab("status")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "status" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Transport & Outbox
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`p-4 rounded-xl text-xs flex items-center gap-2 ${
          feedback.type === "success" ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-800 border border-rose-200"
        }`}>
          {feedback.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* TAB 1: COMPOSE */}
      {activeTab === "compose" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Compose Card */}
          <div className="lg:col-span-2 space-y-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Send className="w-4 h-4 text-indigo-600" />
              1. Compose Message
            </h3>

            {/* Title */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Notification Subject / Title
              </label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Final Evaluation Notice {{cycle_name}}"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            {/* Safe Placeholders */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  Insert Safe Placeholders
                </span>
                <span className="text-[11px] text-slate-400">Strictly sanitized plain-text</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["first_name", "full_name", "cycle_name", "branch_name", "team_name", "project_code", "supervisor_name", "evaluation_date"].map(ph => (
                  <button
                    key={ph}
                    type="button"
                    onClick={() => insertPlaceholder(ph)}
                    className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-mono font-medium transition-colors"
                  >
                    {`{{${ph}}}`}
                  </button>
                ))}
              </div>
            </div>

            {/* Body */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Notification Body
              </label>
              <textarea
                rows={5}
                value={body}
                onChange={e => setBody(e.target.value)}
                placeholder="Write message... e.g. Hi {{first_name}}, your project evaluation is scheduled."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-sans leading-relaxed"
              />
            </div>

            {/* Priority & Destinations */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Priority Level
                </label>
                <select
                  value={priority}
                  onChange={e => setPriority(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-indigo-500"
                >
                  <option value="NORMAL">NORMAL (General updates)</option>
                  <option value="IMPORTANT">IMPORTANT (Cycle & project deadlines)</option>
                  <option value="URGENT">URGENT (Rescheduled evaluation / critical)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Deep-Link Destination
                </label>
                <select
                  value={destinationType}
                  onChange={e => setDestinationType(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-indigo-500"
                >
                  <option value="ACADEMIC_DASHBOARD">Academic Dashboard</option>
                  <option value="ACADEMIC_CYCLE">Academic Cycle</option>
                  <option value="TEAM_INVITATION">Team Invitation Tab</option>
                  <option value="ACADEMIC_PROJECT">Academic Project Details</option>
                  <option value="SUPERVISOR_SELECTION">Supervisor Selection</option>
                  <option value="SUPERVISION_REQUESTS">Supervision Requests</option>
                  <option value="EVALUATION_SCHEDULE">Evaluation Schedule</option>
                  <option value="RESULTS">Results & Moderation</option>
                  <option value="OPPORTUNITIES">Platform Opportunities</option>
                </select>
              </div>
            </div>

            {/* Channels Selection */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <span className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Delivery Channels
              </span>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={channelMain}
                    onChange={e => setChannelMain(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                  />
                  <span>SkillLinkr In-App Inbox & Push Notifications</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={channelEmail}
                    onChange={e => setChannelEmail(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                  />
                  <span>Transactional Branded Email</span>
                </label>
              </div>
            </div>
          </div>

          {/* Audience Filter & Preview Card */}
          <div className="space-y-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Filter className="w-4 h-4 text-indigo-600" />
              2. Target Audience
            </h3>

            {/* Institution Scope Status */}
            <div className="p-3 bg-indigo-50/50 border border-indigo-100 rounded-xl text-xs text-indigo-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <p className="font-bold">Authority Scope:</p>
                <p className="text-[11px] text-indigo-700">
                  {access.isSuperAdmin 
                    ? "Global Super Admin (Multi-Institution Authority)" 
                    : access.isBranchAdmin 
                      ? `Branch Admin (Locked to assigned branch: ${access.branchScopeProgramId})` 
                      : `Super Academic Admin (Locked to ${access.institutionName || access.domain})`}
                </p>
              </div>
            </div>

            {/* User Type */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Recipient Role
              </label>
              <select
                value={userType}
                onChange={e => setUserType(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-indigo-500"
              >
                <option value="all">Students & Faculty (Both)</option>
                <option value="students">Students Only</option>
                <option value="faculty">Faculty Only</option>
              </select>
            </div>

            {/* Cohorts Filter */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Cohort Filter
              </label>
              <select
                value={cohort}
                onChange={e => setCohort(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-indigo-500"
              >
                <option value="all">All in Selected Scope</option>
                <option value="without_supervisor">Students WITHOUT Supervisor</option>
                <option value="with_supervisor">Students WITH Supervisor</option>
                <option value="without_project">Students WITHOUT Allocated Project</option>
                <option value="with_project">Students WITH Allocated Project</option>
              </select>
            </div>

            {/* Preview Action */}
            <button
              type="button"
              onClick={handlePreview}
              disabled={previewLoading}
              className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-slate-600" />
              {previewLoading ? "Calculating Audience..." : "Preview Recipient Count"}
            </button>

            {/* Preview Result Snapshot */}
            {previewData && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Recipients Matched</span>
                  <span className="text-base font-extrabold text-indigo-600">{previewData.totalRecipients}</span>
                </div>

                {previewData.sampleRendered && (
                  <div className="pt-2 border-t border-slate-200 text-xs space-y-1">
                    <p className="font-bold text-slate-700">Sample Personalization Preview:</p>
                    <p className="font-semibold text-slate-800 truncate">{previewData.sampleRendered.title}</p>
                    <p className="text-slate-600 text-[11px] line-clamp-3">{previewData.sampleRendered.body}</p>
                  </div>
                )}
              </div>
            )}

            {/* Dispatch Action */}
            <button
              type="button"
              onClick={handleInitiateSend}
              disabled={sending}
              className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? "Dispatching Campaign..." : `Send Notification Campaign`}
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: HISTORY */}
      {activeTab === "history" && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-600" />
              Campaign Execution History
            </h3>
            <button
              onClick={fetchHistory}
              disabled={historyLoading}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {campaigns.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              No custom notification campaigns dispatched yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Subject / Title</th>
                    <th className="py-2.5 px-3">Role / Sender</th>
                    <th className="py-2.5 px-3">Recipients</th>
                    <th className="py-2.5 px-3">Channels</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Snapshot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {campaigns.map((camp: any) => (
                    <tr key={camp.id} className="hover:bg-slate-50">
                      <td className="py-3 px-3 text-slate-600">
                        {new Date(camp.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900 max-w-xs truncate">
                        {camp.title}
                      </td>
                      <td className="py-3 px-3 text-slate-600">{camp.author_role}</td>
                      <td className="py-3 px-3 font-bold text-indigo-600">{camp.resolved_recipient_count}</td>
                      <td className="py-3 px-3 text-slate-500">{(camp.channels || []).join(', ')}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          camp.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {camp.status}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          onClick={() => setSelectedCampaign(camp)}
                          className="text-indigo-600 hover:text-indigo-800 font-semibold underline text-xs"
                        >
                          View Snapshot
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TRANSPORT STATUS */}
      {activeTab === "status" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Mail className="w-4 h-4 text-indigo-600" />
              Email Transport Configuration
            </h3>

            {readiness ? (
              <div className="space-y-3 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Active Provider:</span>
                  <span className="font-bold text-indigo-600">{readiness.config?.activeProvider}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">SMTP Relay Status:</span>
                  <span className="font-semibold text-slate-800">{readiness.config?.smtpConfigured ? 'Configured (SES / Custom SMTP)' : 'Local Mailpit Capture'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Sender Address:</span>
                  <span className="font-mono text-slate-700">{readiness.config?.fromAddress}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Sender Name:</span>
                  <span className="text-slate-700">{readiness.config?.fromName}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-500">Secret Integrity:</span>
                  <span className="font-bold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Zero Client Exposure
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Loading readiness state...</p>
            )}

            <button
              onClick={handleTestEmail}
              disabled={testEmailSending}
              className="mt-2 w-full py-2.5 px-4 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {testEmailSending ? "Sending Test Email..." : "Send Verification Test Email"}
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Transactional Outbox State
            </h3>

            {readiness?.outbox ? (
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl text-center">
                  <span className="block text-xl font-black text-amber-700">{readiness.outbox.pending}</span>
                  <span className="text-[10px] font-bold text-amber-800 uppercase">Pending</span>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-center">
                  <span className="block text-xl font-black text-emerald-700">{readiness.outbox.sent}</span>
                  <span className="text-[10px] font-bold text-emerald-800 uppercase">Sent</span>
                </div>
                <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-center">
                  <span className="block text-xl font-black text-rose-700">{readiness.outbox.failed}</span>
                  <span className="text-[10px] font-bold text-rose-800 uppercase">Failed</span>
                </div>
              </div>
            ) : null}

            <p className="text-xs text-slate-500 leading-relaxed">
              Academic state mutations are committed first, ensuring that network interruptions or email delivery delays never roll back legitimate grading, supervision, or cycle operations.
            </p>
          </div>
        </div>
      )}

      {/* Large Send Confirmation Modal */}
      {showLargeSendModal && previewData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center gap-3 text-amber-600">
              <AlertTriangle className="w-6 h-6" />
              <h4 className="text-base font-bold text-slate-900">Large Send Confirmation</h4>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This notification campaign will be sent to <strong className="text-slate-900">{previewData.totalRecipients}</strong> users across the selected institutional audience.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowLargeSendModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeSend}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-colors"
              >
                Confirm & Dispatch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Campaign Snapshot Detail Modal */}
      {selectedCampaign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl border border-slate-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="text-sm font-bold text-slate-900">Campaign Recipient Snapshot</h4>
              <button
                onClick={() => setSelectedCampaign(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                Close
              </button>
            </div>
            <div className="text-xs space-y-2 text-slate-600">
              <p><strong className="text-slate-800">Subject:</strong> {selectedCampaign.title}</p>
              <p><strong className="text-slate-800">Resolved Count:</strong> {selectedCampaign.resolved_recipient_count}</p>
              <div className="border border-slate-200 rounded-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
                {(selectedCampaign.recipient_snapshot || []).map((r: any, idx: number) => (
                  <div key={idx} className="p-2.5 flex justify-between text-[11px]">
                    <span className="font-semibold text-slate-800">{r.email}</span>
                    <span className="text-slate-500 uppercase">{r.userType}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
