"use client";

import React, { useState, useEffect } from "react";
import {
  Building2, Globe, Plus, Shield, CheckCircle2, AlertTriangle,
  RefreshCw, Power, PowerOff, ShieldAlert, ArrowRight, ExternalLink,
  Server, UserCheck, Layers, CheckCircle, XCircle, Loader2,
  Archive, Trash2, Download, Lock, FileArchive, DollarSign,
  Search, ChevronDown, ChevronUp, MapPin, X, Sliders
} from "lucide-react";
import { KNOWN_COLLEGES, lookupKnownCollegeByDomain, lookupKnownCollegeByName } from "@/lib/constants/known-colleges";

interface UniversityRecord {
  id: string;
  code: string;
  name: string;
  short_name?: string;
  city?: string;
  state?: string;
  country?: string;
  website?: string;
  status: string;
  main_sync_status: string;
  last_sync_at?: string;
  last_sync_error?: string;
  created_at: string;
  domains: Array<{
    id: string;
    domain: string;
    active: boolean;
    is_primary: boolean;
  }>;
  superAdminEmail?: string;
  entitlements?: Record<string, boolean>;
}

interface UniversityProvisioningManagerProps {
  access: {
    isSuperAdmin: boolean;
    isAdmin: boolean;
    institutionId: string | null;
  };
}

export function UniversityProvisioningManager({ access }: UniversityProvisioningManagerProps) {
  const [universities, setUniversities] = useState<UniversityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedMobileIds, setExpandedMobileIds] = useState<Record<string, boolean>>({});

  const toggleMobileExpand = (id: string) => {
    setExpandedMobileIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredUniversities = universities.filter(u => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      (u.name && u.name.toLowerCase().includes(q)) ||
      (u.code && u.code.toLowerCase().includes(q)) ||
      (u.short_name && u.short_name.toLowerCase().includes(q)) ||
      (u.city && u.city.toLowerCase().includes(q)) ||
      (u.state && u.state.toLowerCase().includes(q)) ||
      (u.status && u.status.toLowerCase().includes(q)) ||
      (u.domains || []).some(d => d.domain && d.domain.toLowerCase().includes(q))
    );
  });

  // Add University Modal (Automated Provisioning Workflow)
  const [showAddModal, setShowAddModal] = useState(false);
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formShortName, setFormShortName] = useState("");
  const [formSlug, setFormSlug] = useState("");
  const [formPrimaryDomain, setFormPrimaryDomain] = useState("");
  const [formAdditionalDomains, setFormAdditionalDomains] = useState("");
  const [formAdminEmail, setFormAdminEmail] = useState("");
  const [formGlobalAccess, setFormGlobalAccess] = useState(true);
  const [formAcademicProjects, setFormAcademicProjects] = useState(true);
  const [formCity, setFormCity] = useState("");
  const [formState, setFormState] = useState("");
  const [formWebsite, setFormWebsite] = useState("");

  const handleDomainChange = (val: string) => {
    setFormPrimaryDomain(val);
    const known = lookupKnownCollegeByDomain(val);
    if (known) {
      if (!formName) setFormName(known.name);
      if (!formCode) setFormCode(known.code || known.name.substring(0, 4).toUpperCase());
      if (!formSlug) setFormSlug((known.code || known.name).toLowerCase().replace(/[^a-z0-9]/g, ''));
      if (!formCity) setFormCity(known.city);
      if (!formState) setFormState(known.state);
    }
  };

  const handleNameChange = (val: string) => {
    setFormName(val);
    const known = lookupKnownCollegeByName(val);
    if (known) {
      if (!formCode) setFormCode(known.code || "");
      if (!formSlug) setFormSlug((known.code || known.name).toLowerCase().replace(/[^a-z0-9]/g, ''));
      if (!formPrimaryDomain) setFormPrimaryDomain(known.domain);
      if (!formCity) setFormCity(known.city);
      if (!formState) setFormState(known.state);
    }
  };
  // Provision form modules: Separate Student and Faculty components
  const [provisionRoleTab, setProvisionRoleTab] = useState<"student" | "faculty">("student");
  const [studentModules, setStudentModules] = useState({
    discover: true,
    formTeams: true,
    directChat: true,
    anonymousChat: true,
    swapMode: true, // Merged Hostel & Room Swap with Section Swap
    rooms: true,
    opportunities: true,
    interCollege: true,
    codingArena: false,
    reputation: true,
  });
  const [facultyModules, setFacultyModules] = useState({
    discover: true,
    formTeams: true,
    directChat: true,
    anonymousChat: false, // Default disabled for faculty
    rooms: false,         // Default disabled for faculty
    opportunities: true,
    interCollege: true,
    codingArena: true,
    reputation: true,
  });
  const [submitting, setSubmitting] = useState(false);

  // Provisioning Job Progress Modal
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState<any | null>(null);
  const [jobSteps, setJobSteps] = useState<any[]>([]);
  const [pollingJob, setPollingJob] = useState(false);

  // Add Domain Modal
  const [domainModalTarget, setDomainModalTarget] = useState<UniversityRecord | null>(null);
  const [newDomain, setNewDomain] = useState("");
  const [newDomainPrimary, setNewDomainPrimary] = useState(false);

  // Last Domain Confirmation
  const [pendingDeactivation, setPendingDeactivation] = useState<{ domain: string; isLast: boolean } | null>(null);

  // Domain Feature Entitlements Modal: Separate Student and Faculty permissions
  const [accessModalTarget, setAccessModalTarget] = useState<UniversityRecord | null>(null);
  const [accessRoleTab, setAccessRoleTab] = useState<"student" | "faculty">("student");
  const [studentAccessEntitlements, setStudentAccessEntitlements] = useState<Record<string, boolean>>({
    DISCOVER: true,
    DIRECT_CHAT: true,
    ANONYMOUS_CHAT: true,
    SWAP_MODE: true,
    ROOM_SWAP: true,
    NON_ACADEMIC_TEAMS: true,
    OPPORTUNITIES: true,
    INTER_COLLEGE_DISCOVERY: true,
    CODING_ARENA: false,
    REPUTATION_LEADERBOARD: true,
  });
  const [facultyAccessEntitlements, setFacultyAccessEntitlements] = useState<Record<string, boolean>>({
    DISCOVER: true,
    DIRECT_CHAT: true,
    ANONYMOUS_CHAT: false, // Default disabled for faculty
    ROOM_SWAP: false,     // Default disabled for faculty
    NON_ACADEMIC_TEAMS: true,
    OPPORTUNITIES: true,
    INTER_COLLEGE_DISCOVERY: true,
    CODING_ARENA: true,
    REPUTATION_LEADERBOARD: true,
  });
  const [loadingEntitlements, setLoadingEntitlements] = useState(false);
  const [savingEntitlements, setSavingEntitlements] = useState(false);

  const handleOpenAccessModal = (u: UniversityRecord) => {
    // Open dialog immediately with zero lag
    setAccessModalTarget(u);
    setAccessRoleTab("student");
    setLoadingEntitlements(false);

    const applyRawEntitlements = (raw: any) => {
      const stuRaw = raw.student || raw || {};
      const fallbackSwap = Boolean(stuRaw.SWAP_MODE ?? stuRaw.HOSTEL_SWAP ?? stuRaw.SECTION_SWAP ?? false);
      const fallbackRooms = stuRaw.ROOMS !== undefined 
        ? Boolean(stuRaw.ROOMS) 
        : (stuRaw.ROOM_SWAP !== undefined ? Boolean(stuRaw.ROOM_SWAP) : (stuRaw.CAMPUS_ROOMS !== undefined ? Boolean(stuRaw.CAMPUS_ROOMS) : true));

      setStudentAccessEntitlements({
        DISCOVER: stuRaw.DISCOVER !== undefined ? Boolean(stuRaw.DISCOVER) : true,
        DIRECT_CHAT: stuRaw.DIRECT_CHAT !== undefined ? Boolean(stuRaw.DIRECT_CHAT) : true,
        ANONYMOUS_CHAT: stuRaw.ANONYMOUS_CHAT !== undefined ? Boolean(stuRaw.ANONYMOUS_CHAT) : true,
        SWAP_MODE: fallbackSwap,
        ROOM_SWAP: fallbackRooms,
        NON_ACADEMIC_TEAMS: stuRaw.NON_ACADEMIC_TEAMS !== undefined ? Boolean(stuRaw.NON_ACADEMIC_TEAMS) : (stuRaw.FORM_TEAMS !== undefined ? Boolean(stuRaw.FORM_TEAMS) : true),
        OPPORTUNITIES: stuRaw.OPPORTUNITIES !== undefined ? Boolean(stuRaw.OPPORTUNITIES) : true,
        INTER_COLLEGE_DISCOVERY: stuRaw.INTER_COLLEGE_DISCOVERY !== undefined ? Boolean(stuRaw.INTER_COLLEGE_DISCOVERY) : true,
        CODING_ARENA: stuRaw.CODING_ARENA !== undefined ? Boolean(stuRaw.CODING_ARENA) : false,
        REPUTATION_LEADERBOARD: stuRaw.REPUTATION_LEADERBOARD !== undefined ? Boolean(stuRaw.REPUTATION_LEADERBOARD) : (stuRaw.REPUTATION !== undefined ? Boolean(stuRaw.REPUTATION) : true),
      });

      const facRaw = raw.faculty || {
        DISCOVER: true,
        DIRECT_CHAT: true,
        ANONYMOUS_CHAT: false,
        ROOM_SWAP: false,
        NON_ACADEMIC_TEAMS: true,
        OPPORTUNITIES: true,
        INTER_COLLEGE_DISCOVERY: true,
        CODING_ARENA: true,
        REPUTATION_LEADERBOARD: true,
      };
      const fallbackFacRooms = facRaw.ROOMS !== undefined 
        ? Boolean(facRaw.ROOMS) 
        : (facRaw.ROOM_SWAP !== undefined ? Boolean(facRaw.ROOM_SWAP) : (facRaw.CAMPUS_ROOMS !== undefined ? Boolean(facRaw.CAMPUS_ROOMS) : false));

      setFacultyAccessEntitlements({
        DISCOVER: facRaw.DISCOVER !== undefined ? Boolean(facRaw.DISCOVER) : true,
        DIRECT_CHAT: facRaw.DIRECT_CHAT !== undefined ? Boolean(facRaw.DIRECT_CHAT) : true,
        ANONYMOUS_CHAT: facRaw.ANONYMOUS_CHAT !== undefined ? Boolean(facRaw.ANONYMOUS_CHAT) : false,
        ROOM_SWAP: fallbackFacRooms,
        NON_ACADEMIC_TEAMS: facRaw.NON_ACADEMIC_TEAMS !== undefined ? Boolean(facRaw.NON_ACADEMIC_TEAMS) : (facRaw.FORM_TEAMS !== undefined ? Boolean(facRaw.FORM_TEAMS) : true),
        OPPORTUNITIES: facRaw.OPPORTUNITIES !== undefined ? Boolean(facRaw.OPPORTUNITIES) : true,
        INTER_COLLEGE_DISCOVERY: facRaw.INTER_COLLEGE_DISCOVERY !== undefined ? Boolean(facRaw.INTER_COLLEGE_DISCOVERY) : true,
        CODING_ARENA: facRaw.CODING_ARENA !== undefined ? Boolean(facRaw.CODING_ARENA) : true,
        REPUTATION_LEADERBOARD: facRaw.REPUTATION_LEADERBOARD !== undefined ? Boolean(facRaw.REPUTATION_LEADERBOARD) : (facRaw.REPUTATION !== undefined ? Boolean(facRaw.REPUTATION) : true),
      });
    };

    if (u.entitlements) {
      applyRawEntitlements(u.entitlements);
    }

    // Refresh latest in background
    fetch(`/api/ams/platform/entitlements?institutionId=${encodeURIComponent(u.id)}`)
      .then(res => res.json())
      .then(data => {
        if (data.entitlements) {
          applyRawEntitlements(data.entitlements);
        }
      })
      .catch(err => {
        console.warn("Failed to background refresh entitlements:", err);
      });
  };

  const handleSaveAccessEntitlements = async () => {
    if (!accessModalTarget) return;
    setSavingEntitlements(true);
    try {
      const studentPayload = {
        ...studentAccessEntitlements,
        HOSTEL_SWAP: studentAccessEntitlements.SWAP_MODE,
        SECTION_SWAP: studentAccessEntitlements.SWAP_MODE,
        ROOMS: studentAccessEntitlements.ROOM_SWAP,
        CAMPUS_ROOMS: studentAccessEntitlements.ROOM_SWAP,
        INDIA_ROOMS: studentAccessEntitlements.ROOM_SWAP,
        FORM_TEAMS: studentAccessEntitlements.NON_ACADEMIC_TEAMS,
        REPUTATION: studentAccessEntitlements.REPUTATION_LEADERBOARD,
        INTER_COLLEGE: studentAccessEntitlements.INTER_COLLEGE_DISCOVERY,
      };

      const facultyPayload = {
        ...facultyAccessEntitlements,
        SWAP_MODE: false,
        HOSTEL_SWAP: false,
        SECTION_SWAP: false,
        ROOMS: facultyAccessEntitlements.ROOM_SWAP,
        CAMPUS_ROOMS: facultyAccessEntitlements.ROOM_SWAP,
        INDIA_ROOMS: facultyAccessEntitlements.ROOM_SWAP,
        FORM_TEAMS: facultyAccessEntitlements.NON_ACADEMIC_TEAMS,
        REPUTATION: facultyAccessEntitlements.REPUTATION_LEADERBOARD,
        INTER_COLLEGE: facultyAccessEntitlements.INTER_COLLEGE_DISCOVERY,
      };

      const payloadEntitlements: Record<string, any> = {
        ...studentPayload,
        student: studentPayload,
        faculty: facultyPayload,
      };
      accessModalTarget.entitlements = payloadEntitlements;

      const res = await fetch("/api/ams/platform/entitlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: "MAIN_FEATURE",
          institutionId: accessModalTarget.id,
          entitlements: payloadEntitlements,
        })
      });
      if (!res.ok) throw new Error("Failed to update domain access");
      setFeedback({
        type: "success",
        message: `Feature access updated successfully for ${accessModalTarget.name} (${(accessModalTarget.domains || []).map(d => d.domain).join(", ")})`
      });
      setAccessModalTarget(null);
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Failed to save access settings" });
    } finally {
      setSavingEntitlements(false);
    }
  };

  // Offboarding Lifecycle Modal
  const [offboardingTarget, setOffboardingTarget] = useState<UniversityRecord | null>(null);
  const [offboardingDetails, setOffboardingDetails] = useState<any | null>(null);
  const [offboardingLoading, setOffboardingLoading] = useState(false);
  const [offboardingActionLoading, setOffboardingActionLoading] = useState(false);
  const [showOffboardModal, setShowOffboardModal] = useState(false);
  const [registrarEmailInput, setRegistrarEmailInput] = useState("");

  const handleOpenOffboarding = async (u: UniversityRecord) => {
    setOffboardingTarget(u);
    setShowOffboardModal(true);
    setOffboardingLoading(true);
    try {
      const res = await fetch(`/api/ams/platform/tenants/${u.id}/offboarding`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load offboarding details");
      setOffboardingDetails(data);
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setOffboardingLoading(false);
    }
  };

  const handleOffboardAction = async (action: string, extra: any = {}) => {
    if (!offboardingTarget) return;
    setOffboardingActionLoading(true);
    try {
      const res = await fetch(`/api/ams/platform/tenants/${offboardingTarget.id}/offboarding`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to execute ${action}`);
      setFeedback({ type: "success", message: `Offboarding action '${action}' executed successfully.` });
      // Refresh status
      await handleOpenOffboarding(offboardingTarget);
      await fetchUniversities();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setOffboardingActionLoading(false);
    }
  };

  useEffect(() => {
    fetchUniversities();
  }, []);

  const fetchUniversities = async () => {
    if (universities.length === 0) {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/ams/platform/universities");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load universities");
      setUniversities(data.universities || []);
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleStartProvisioning = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlug = formSlug.trim().toLowerCase() || formCode.trim().toLowerCase();
    if (!formName.trim() || !cleanSlug || !formPrimaryDomain.trim()) {
      setFeedback({ type: "error", message: "University Name, Tenant Slug, and Primary Domain are required." });
      return;
    }

    if (formAcademicProjects && !formAdminEmail.trim()) {
      setFeedback({ type: "error", message: "Academic Administrator Email is required when Academic Projects is enabled." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const additional = formAdditionalDomains
        .split(",")
        .map(d => d.trim().toLowerCase())
        .filter(Boolean);

      const res = await fetch("/api/ams/platform/provisioning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          universityName: formName.trim(),
          shortName: (formShortName || formCode || cleanSlug).trim().toUpperCase(),
          tenantSlug: cleanSlug,
          city: formCity.trim(),
          state: formState.trim(),
          country: "India",
          website: formWebsite.trim() || undefined,
          primaryDomain: formPrimaryDomain.trim().toLowerCase(),
          additionalDomains: additional,
          institutionAdmin: formAcademicProjects && formAdminEmail.trim() ? {
            email: formAdminEmail.trim().toLowerCase()
          } : undefined,
          globalSkillLinkrEnabled: formGlobalAccess,
          academicProjectsEnabled: formAcademicProjects,
          studentEntitlements: {
            DISCOVER: formGlobalAccess && studentModules.discover,
            NON_ACADEMIC_TEAMS: formGlobalAccess && studentModules.formTeams,
            FORM_TEAMS: formGlobalAccess && studentModules.formTeams,
            ANONYMOUS_CHAT: formGlobalAccess && studentModules.anonymousChat,
            DIRECT_CHAT: formGlobalAccess && studentModules.directChat,
            DIRECT_MESSAGING: formGlobalAccess && studentModules.directChat,
            OPPORTUNITIES: formGlobalAccess && studentModules.opportunities,
            ROOM_SWAP: formGlobalAccess && studentModules.rooms,
            ROOMS: formGlobalAccess && studentModules.rooms,
            CAMPUS_ROOMS: formGlobalAccess && studentModules.rooms,
            INDIA_ROOMS: formGlobalAccess && studentModules.rooms,
            SWAP_MODE: formGlobalAccess && studentModules.swapMode,
            HOSTEL_SWAP: formGlobalAccess && studentModules.swapMode,
            SECTION_SWAP: formGlobalAccess && studentModules.swapMode,
            INTER_COLLEGE: formGlobalAccess && studentModules.interCollege,
            INTER_COLLEGE_DISCOVERY: formGlobalAccess && studentModules.interCollege,
            CODING_ARENA: formGlobalAccess && studentModules.codingArena,
            REPUTATION: formGlobalAccess && studentModules.reputation,
            REPUTATION_LEADERBOARD: formGlobalAccess && studentModules.reputation,
          },
          facultyEntitlements: {
            DISCOVER: formGlobalAccess && facultyModules.discover,
            NON_ACADEMIC_TEAMS: formGlobalAccess && facultyModules.formTeams,
            FORM_TEAMS: formGlobalAccess && facultyModules.formTeams,
            ANONYMOUS_CHAT: formGlobalAccess && facultyModules.anonymousChat,
            DIRECT_CHAT: formGlobalAccess && facultyModules.directChat,
            DIRECT_MESSAGING: formGlobalAccess && facultyModules.directChat,
            OPPORTUNITIES: formGlobalAccess && facultyModules.opportunities,
            ROOM_SWAP: formGlobalAccess && facultyModules.rooms,
            ROOMS: formGlobalAccess && facultyModules.rooms,
            CAMPUS_ROOMS: formGlobalAccess && facultyModules.rooms,
            INDIA_ROOMS: formGlobalAccess && facultyModules.rooms,
            SWAP_MODE: false,
            HOSTEL_SWAP: false,
            SECTION_SWAP: false,
            INTER_COLLEGE: formGlobalAccess && facultyModules.interCollege,
            INTER_COLLEGE_DISCOVERY: formGlobalAccess && facultyModules.interCollege,
            CODING_ARENA: formGlobalAccess && facultyModules.codingArena,
            REPUTATION: formGlobalAccess && facultyModules.reputation,
            REPUTATION_LEADERBOARD: formGlobalAccess && facultyModules.reputation,
          },
          mainEntitlements: {
            DISCOVER: formGlobalAccess && studentModules.discover,
            NON_ACADEMIC_TEAMS: formGlobalAccess && studentModules.formTeams,
            ANONYMOUS_CHAT: formGlobalAccess && studentModules.anonymousChat,
            DIRECT_CHAT: formGlobalAccess && studentModules.directChat,
            OPPORTUNITIES: formGlobalAccess && studentModules.opportunities,
            ROOM_SWAP: formGlobalAccess && studentModules.rooms,
            ROOMS: formGlobalAccess && studentModules.rooms,
            CAMPUS_ROOMS: formGlobalAccess && studentModules.rooms,
            INDIA_ROOMS: formGlobalAccess && studentModules.rooms,
            SWAP_MODE: formGlobalAccess && studentModules.swapMode,
            HOSTEL_SWAP: formGlobalAccess && studentModules.swapMode,
            SECTION_SWAP: formGlobalAccess && studentModules.swapMode,
            CODING_ARENA: formGlobalAccess && studentModules.codingArena,
            REPUTATION_LEADERBOARD: formGlobalAccess && studentModules.reputation,
            student: {
              DISCOVER: formGlobalAccess && studentModules.discover,
              FORM_TEAMS: formGlobalAccess && studentModules.formTeams,
              NON_ACADEMIC_TEAMS: formGlobalAccess && studentModules.formTeams,
              ANONYMOUS_CHAT: formGlobalAccess && studentModules.anonymousChat,
              DIRECT_CHAT: formGlobalAccess && studentModules.directChat,
              DIRECT_MESSAGING: formGlobalAccess && studentModules.directChat,
              OPPORTUNITIES: formGlobalAccess && studentModules.opportunities,
              ROOM_SWAP: formGlobalAccess && studentModules.rooms,
              ROOMS: formGlobalAccess && studentModules.rooms,
              CAMPUS_ROOMS: formGlobalAccess && studentModules.rooms,
              INDIA_ROOMS: formGlobalAccess && studentModules.rooms,
              SWAP_MODE: formGlobalAccess && studentModules.swapMode,
              HOSTEL_SWAP: formGlobalAccess && studentModules.swapMode,
              SECTION_SWAP: formGlobalAccess && studentModules.swapMode,
              INTER_COLLEGE: formGlobalAccess && studentModules.interCollege,
              INTER_COLLEGE_DISCOVERY: formGlobalAccess && studentModules.interCollege,
              CODING_ARENA: formGlobalAccess && studentModules.codingArena,
              REPUTATION: formGlobalAccess && studentModules.reputation,
              REPUTATION_LEADERBOARD: formGlobalAccess && studentModules.reputation,
            },
            faculty: {
              DISCOVER: formGlobalAccess && facultyModules.discover,
              FORM_TEAMS: formGlobalAccess && facultyModules.formTeams,
              NON_ACADEMIC_TEAMS: formGlobalAccess && facultyModules.formTeams,
              ANONYMOUS_CHAT: formGlobalAccess && facultyModules.anonymousChat,
              DIRECT_CHAT: formGlobalAccess && facultyModules.directChat,
              DIRECT_MESSAGING: formGlobalAccess && facultyModules.directChat,
              OPPORTUNITIES: formGlobalAccess && facultyModules.opportunities,
              ROOM_SWAP: formGlobalAccess && facultyModules.rooms,
              ROOMS: formGlobalAccess && facultyModules.rooms,
              CAMPUS_ROOMS: formGlobalAccess && facultyModules.rooms,
              INDIA_ROOMS: formGlobalAccess && facultyModules.rooms,
              SWAP_MODE: false,
              HOSTEL_SWAP: false,
              SECTION_SWAP: false,
              INTER_COLLEGE: formGlobalAccess && facultyModules.interCollege,
              INTER_COLLEGE_DISCOVERY: formGlobalAccess && facultyModules.interCollege,
              CODING_ARENA: formGlobalAccess && facultyModules.codingArena,
              REPUTATION: formGlobalAccess && facultyModules.reputation,
              REPUTATION_LEADERBOARD: formGlobalAccess && facultyModules.reputation,
            }
          },
          deploymentMode: "SHARED_DB"
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to start university provisioning");
      }

      const job = data.job;
      setActiveJobId(job.id);
      setJobProgress(job);
      setShowAddModal(false);
      resetForm();
      fetchJobDetails(job.id);
      fetchUniversities();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const fetchJobDetails = async (jobId: string) => {
    try {
      const res = await fetch(`/api/ams/platform/provisioning/${jobId}`);
      const data = await res.json();
      if (res.ok && data.job) {
        setJobProgress(data.job);
        setJobSteps(data.steps || []);
      }
    } catch { }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      setPollingJob(true);
      const res = await fetch(`/api/ams/platform/provisioning/${jobId}/retry`, {
        method: "POST"
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || "Failed to retry job");
      fetchJobDetails(jobId);
      fetchUniversities();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setPollingJob(false);
    }
  };

  const resetForm = () => {
    setFormName("");
    setFormCode("");
    setFormShortName("");
    setFormSlug("");
    setFormCity("");
    setFormState("");
    setFormWebsite("");
    setFormPrimaryDomain("");
    setFormAdditionalDomains("");
    setFormAdminEmail("");
    setFormGlobalAccess(true);
    setFormAcademicProjects(true);
    setStudentModules({
      discover: true,
      formTeams: true,
      directChat: true,
      anonymousChat: true,
      swapMode: true,
      rooms: true,
      opportunities: true,
      interCollege: true,
      codingArena: false,
      reputation: true,
    });
    setFacultyModules({
      discover: true,
      formTeams: true,
      directChat: true,
      anonymousChat: false,
      rooms: false,
      opportunities: true,
      interCollege: true,
      codingArena: true,
      reputation: true,
    });
  };

  const handleAddDomain = async () => {
    if (!domainModalTarget || !newDomain.trim()) return;

    try {
      const res = await fetch(`/api/ams/platform/universities/${domainModalTarget.id}/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_DOMAIN",
          domain: newDomain.trim(),
          isPrimary: newDomainPrimary
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add domain");

      setFeedback({ type: "success", message: `Domain "${newDomain.trim()}" added to ${domainModalTarget.name}.` });
      setDomainModalTarget(null);
      setNewDomain("");
      fetchUniversities();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    }
  };

  const handleDeactivateDomainClick = (domainRecord: any, allDomains: any[]) => {
    const activeCount = allDomains.filter(d => d.active).length;
    if (activeCount <= 1) {
      setPendingDeactivation({ domain: domainRecord.domain, isLast: true });
    } else {
      executeDomainDeactivation(domainRecord.domain);
    }
  };

  const executeDomainDeactivation = async (domain: string) => {
    setPendingDeactivation(null);
    try {
      const res = await fetch(`/api/ams/platform/universities/dummy/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEACTIVATE_DOMAIN",
          domain
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to deactivate domain");

      setFeedback({ type: "success", message: `Domain "${domain}" deactivated.` });
      fetchUniversities();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    }
  };

  const handleReactivateDomain = async (domain: string) => {
    try {
      const res = await fetch(`/api/ams/platform/universities/dummy/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REACTIVATE_DOMAIN",
          domain
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reactivate domain");

      setFeedback({ type: "success", message: `Domain "${domain}" reactivated.` });
      fetchUniversities();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Building2 className="w-5 h-5 text-indigo-600" />
            University Provisioning &amp; Tenant Governance
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Authoritative Control Plane. Automated, idempotent provisioning of university tenants and identity domains.
          </p>
        </div>

        {access.isSuperAdmin && (
          <button
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Provision University
          </button>
        )}
      </div>

      {feedback && (
        <div className={`p-4 rounded-xl border flex items-center justify-between text-sm ${feedback.type === "success"
            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
            : "bg-rose-50 border-rose-200 text-rose-800"
          }`}>
          <span>{feedback.message}</span>
          <button onClick={() => setFeedback(null)} className="text-xs font-semibold underline hover:opacity-80">
            Dismiss
          </button>
        </div>
      )}

      {/* University Records Table & Responsive Mobile View */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Header & Search Bar */}
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between w-full sm:w-auto gap-2">
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
              <span>Provisioned Universities</span>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                {searchQuery.trim() ? `${filteredUniversities.length} of ${universities.length}` : universities.length}
              </span>
            </span>
            <button
              onClick={fetchUniversities}
              disabled={loading}
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-50 transition-colors sm:hidden"
              title="Refresh list"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, code, domain, city..."
                className="w-full pl-9 pr-8 py-1.5 text-xs bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 focus:border-indigo-500 rounded-xl transition-all outline-hidden text-slate-900 placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              onClick={fetchUniversities}
              disabled={loading}
              className="hidden sm:inline-flex p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-50 transition-colors"
              title="Refresh list"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-500 text-sm">Loading universities...</div>
        ) : universities.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-sm">No universities provisioned yet.</div>
        ) : filteredUniversities.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm space-y-2">
            <p>No universities found matching <span className="font-semibold text-slate-700">"{searchQuery}"</span></p>
            <button
              onClick={() => setSearchQuery("")}
              className="text-xs text-indigo-600 hover:underline font-semibold"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <>
            {/* MOBILE VIEW (< md): Only University Name + Status Symbol (Green/Red) + Dropdown Button */}
            <div className="block md:hidden divide-y divide-slate-100">
              {filteredUniversities.map((u) => {
                const isExpanded = !!expandedMobileIds[u.id];
                const isActive = u.status === "active";
                return (
                  <div key={u.id} className="transition-colors hover:bg-slate-50/40">
                    {/* Collapsed Header: University Name + Status Symbol + Dropdown Button */}
                    <div
                      onClick={() => toggleMobileExpand(u.id)}
                      className="p-3.5 flex items-center justify-between gap-3 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {/* Status Symbol: Green for active, Red for Suspended/non-active */}
                        <span
                          className={`inline-block w-3 h-3 rounded-full shrink-0 shadow-xs ${isActive
                              ? "bg-emerald-500 ring-4 ring-emerald-100"
                              : "bg-rose-500 ring-4 ring-rose-100"
                            }`}
                          title={isActive ? "Status: Active" : "Status: Suspended / Inactive"}
                        />
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-slate-900 text-sm truncate block">
                            {u.name}
                          </span>
                        </div>
                      </div>

                      {/* Dropdown Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMobileExpand(u.id);
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 shrink-0 transition-colors"
                        aria-label={isExpanded ? "Collapse university details" : "Expand university details"}
                        title={isExpanded ? "Collapse details" : "View full details"}
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-700" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-700" />
                        )}
                      </button>
                    </div>

                    {/* Accordion / Dropdown Details */}
                    {isExpanded && (
                      <div className="px-3.5 pb-4 pt-1 space-y-3 bg-slate-50/70 border-t border-slate-100 text-xs">
                        {/* Code / Slug */}
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-slate-500 font-medium">Code / Slug:</span>
                          <span className="px-2 py-0.5 bg-slate-200/80 text-slate-800 rounded font-mono font-bold text-xs">
                            {u.code}
                          </span>
                        </div>

                        {/* Location */}
                        {(u.city || u.state) && (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 font-medium">Location:</span>
                            <span className="flex items-center gap-1 text-slate-700 font-medium">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              {u.city}{u.state ? `, ${u.state}` : ""}{u.country ? `, ${u.country}` : ""}
                            </span>
                          </div>
                        )}

                        {/* Website */}
                        {u.website && (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 font-medium">Website:</span>
                            <a
                              href={u.website}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-600 hover:underline flex items-center gap-1 font-medium truncate max-w-[200px]"
                            >
                              <Globe className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{u.website}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          </div>
                        )}

                        {/* Status & Sync Status */}
                        <div className="flex items-center justify-between pt-1 border-t border-slate-200/60">
                          <span className="text-slate-500 font-medium">Status &amp; Sync:</span>
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${isActive
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-emerald-500" : "bg-rose-500"}`} />
                              {u.status.toUpperCase()}
                            </span>

                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${u.main_sync_status === "SYNCED"
                                ? "text-emerald-700 bg-emerald-50 border border-emerald-200 font-semibold"
                                : u.main_sync_status === "SYNC_FAILED"
                                  ? "text-rose-700 bg-rose-50 border border-rose-200 font-semibold"
                                  : "text-amber-700 bg-amber-50 border border-amber-200"
                              }`}>
                              {u.main_sync_status === "SYNCED" ? (
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              ) : u.main_sync_status === "SYNC_FAILED" ? (
                                <AlertTriangle className="w-3 h-3 text-rose-600" />
                              ) : (
                                <RefreshCw className="w-3 h-3 animate-spin text-amber-600" />
                              )}
                              {u.main_sync_status || "PENDING"}
                            </span>
                          </div>
                        </div>

                        {/* Approved Domains */}
                        <div className="pt-1 border-t border-slate-200/60">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
                            Approved Domains
                          </span>
                          <div className="flex flex-wrap gap-1.5 items-center">
                            {(u.domains || []).map(d => (
                              <span
                                key={d.id}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-mono border ${d.active
                                    ? d.is_primary
                                      ? "bg-indigo-50 border-indigo-200 text-indigo-700 font-bold"
                                      : "bg-white border-slate-200 text-slate-700"
                                    : "bg-slate-100 border-slate-200 text-slate-400 line-through"
                                  }`}
                              >
                                {d.domain}
                                {d.is_primary && <span className="text-[10px] text-indigo-500">(Primary)</span>}
                                {access.isSuperAdmin && (
                                  d.active ? (
                                    <button
                                      onClick={() => handleDeactivateDomainClick(d, u.domains)}
                                      className="ml-1 text-slate-400 hover:text-rose-600 font-bold"
                                      title="Deactivate domain"
                                    >
                                      ×
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => handleReactivateDomain(d.domain)}
                                      className="ml-1 text-slate-400 hover:text-emerald-600"
                                      title="Reactivate domain"
                                    >
                                      ↺
                                    </button>
                                  )
                                )}
                              </span>
                            ))}
                            {access.isSuperAdmin && (
                              <button
                                onClick={() => {
                                  setDomainModalTarget(u);
                                  setNewDomain("");
                                  setNewDomainPrimary(false);
                                }}
                                className="px-2 py-0.5 text-xs text-indigo-600 hover:bg-indigo-50 rounded-md border border-dashed border-indigo-300 font-medium"
                              >
                                + Domain
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Action buttons */}
                        <div className="pt-2 border-t border-slate-200/60 flex flex-col gap-2">
                          {access.isSuperAdmin && (
                            <button
                              onClick={() => handleOpenAccessModal(u)}
                              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 transition-colors shadow-2xs"
                            >
                              <Sliders className="w-3.5 h-3.5 text-indigo-600" />
                              Edit Domain Access
                            </button>
                          )}
                          {access.isSuperAdmin && (
                            <button
                              onClick={() => handleOpenOffboarding(u)}
                              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors shadow-2xs"
                            >
                              <Archive className="w-3.5 h-3.5 text-slate-500" />
                              Offboard / Suspend
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* DESKTOP VIEW (>= md): Full Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 text-xs font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">University</th>
                    <th className="py-3 px-4">Code / Slug</th>
                    <th className="py-3 px-4">Approved Domains</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Sync Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredUniversities.map(u => (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        <div>{u.name}</div>
                        {(u.city || u.state) && (
                          <div className="text-xs text-slate-400 font-normal">
                            {u.city}{u.state ? `, ${u.state}` : ''}
                          </div>
                        )}
                        {u.website && (
                          <a
                            href={u.website}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-indigo-600 hover:underline flex items-center gap-1 font-normal mt-0.5"
                          >
                            {u.website} <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md font-bold">
                          {u.code}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {(u.domains || []).map(d => (
                            <span
                              key={d.id}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-mono border ${d.active
                                  ? d.is_primary
                                    ? "bg-indigo-50 border-indigo-200 text-indigo-700 font-bold"
                                    : "bg-slate-50 border-slate-200 text-slate-700"
                                  : "bg-slate-100 border-slate-200 text-slate-400 line-through"
                                }`}
                            >
                              {d.domain}
                              {d.is_primary && <span className="text-[10px] text-indigo-500">(Primary)</span>}
                              {access.isSuperAdmin && (
                                d.active ? (
                                  <button
                                    onClick={() => handleDeactivateDomainClick(d, u.domains)}
                                    className="ml-1 text-slate-400 hover:text-rose-600"
                                    title="Deactivate domain"
                                  >
                                    ×
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleReactivateDomain(d.domain)}
                                    className="ml-1 text-slate-400 hover:text-emerald-600"
                                    title="Reactivate domain"
                                  >
                                    ↺
                                  </button>
                                )
                              )}
                            </span>
                          ))}
                          {access.isSuperAdmin && (
                            <button
                              onClick={() => {
                                setDomainModalTarget(u);
                                setNewDomain("");
                                setNewDomainPrimary(false);
                              }}
                              className="px-1.5 py-0.5 text-xs text-indigo-600 hover:bg-indigo-50 rounded-md border border-dashed border-indigo-300 font-medium"
                            >
                              + Domain
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${u.status === "active"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${u.status === "active" ? "bg-emerald-500" : "bg-slate-400"}`} />
                          {u.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${u.main_sync_status === "SYNCED"
                            ? "text-emerald-600 font-semibold"
                            : u.main_sync_status === "SYNC_FAILED"
                              ? "text-rose-600 font-semibold"
                              : "text-amber-600"
                          }`}>
                          {u.main_sync_status === "SYNCED" ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : u.main_sync_status === "SYNC_FAILED" ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          )}
                          {u.main_sync_status || "PENDING"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {access.isSuperAdmin && (
                            <button
                              onClick={() => handleOpenAccessModal(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 hover:border-indigo-300 transition-colors shadow-2xs"
                              title="Edit access to Discover, Chat, Anonymous Chat, Swap Mode, etc."
                            >
                              <Sliders className="w-3.5 h-3.5 text-indigo-600" />
                              Edit Access
                            </button>
                          )}
                          {access.isSuperAdmin && (
                            <button
                              onClick={() => handleOpenOffboarding(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors shadow-2xs"
                              title="Emergency write-freeze, contract suspension, or cold storage archive"
                            >
                              <Archive className="w-3.5 h-3.5 text-slate-500" />
                              Offboard / Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* PROVISION UNIVERSITY MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Provision University Tenant</h3>
                <p className="text-xs text-slate-500">Automated multi-step tenant provisioning workflow (SHARED_DB).</p>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleStartProvisioning} className="space-y-4 text-xs">
              {/* SECTION: UNIVERSITY */}
              <div>
                <span className="font-bold text-slate-400 uppercase tracking-wider block mb-2">1. University Identity</span>
                <div className="space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                      University Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      list="known-colleges-suggestions"
                      value={formName}
                      onChange={e => handleNameChange(e.target.value)}
                      placeholder="e.g. Kalinga Institute of Industrial Technology"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                    />
                    <datalist id="known-colleges-suggestions">
                      {KNOWN_COLLEGES.map(c => (
                        <option key={c.domain} value={c.name}>
                          {c.city}, {c.state} ({c.domain})
                        </option>
                      ))}
                    </datalist>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Short Name / Code *
                      </label>
                      <input
                        type="text"
                        required
                        value={formCode}
                        onChange={e => {
                          setFormCode(e.target.value);
                          if (!formSlug) setFormSlug(e.target.value.toLowerCase());
                        }}
                        placeholder="e.g. KIIT"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Tenant Slug *
                      </label>
                      <input
                        type="text"
                        required
                        value={formSlug}
                        onChange={e => setFormSlug(e.target.value.toLowerCase())}
                        placeholder="e.g. kiit"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:border-indigo-500"
                      />
                      <span className="text-[10px] text-slate-500 mt-0.5 block">
                        Preview: <strong className="text-slate-700 font-mono">{formSlug ? `${formSlug}.skilllinkr.com` : "..."}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                        City *
                      </label>
                      <input
                        type="text"
                        required
                        value={formCity}
                        onChange={e => setFormCity(e.target.value)}
                        placeholder="e.g. Bhubaneswar"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                        State *
                      </label>
                      <input
                        type="text"
                        required
                        value={formState}
                        onChange={e => setFormState(e.target.value)}
                        placeholder="e.g. Odisha"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Official Website (Optional)
                    </label>
                    <input
                      type="url"
                      value={formWebsite}
                      onChange={e => setFormWebsite(e.target.value)}
                      placeholder="https://kiit.ac.in"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION: DOMAINS */}
              <div className="pt-2 border-t border-slate-100">
                <span className="font-bold text-slate-400 uppercase tracking-wider block mb-2">2. Identity Domains</span>
                <div className="space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Primary Email Domain *
                    </label>
                    <input
                      type="text"
                      required
                      value={formPrimaryDomain}
                      onChange={e => handleDomainChange(e.target.value)}
                      placeholder="e.g. kiit.ac.in"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Additional Domains (Optional, comma-separated)
                    </label>
                    <input
                      type="text"
                      value={formAdditionalDomains}
                      onChange={e => setFormAdditionalDomains(e.target.value)}
                      placeholder="students.kiit.ac.in, faculty.kiit.ac.in"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION: FEATURES & ENTITLEMENTS */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <span className="font-bold text-slate-400 uppercase tracking-wider block">3. Features &amp; Platform Access</span>

                <div className="grid grid-cols-2 gap-3">
                  <label className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${formGlobalAccess ? "border-indigo-200 bg-indigo-50/40" : "border-slate-200 bg-slate-50"
                    }`}>
                    <input
                      type="checkbox"
                      checked={formGlobalAccess}
                      onChange={e => setFormGlobalAccess(e.target.checked)}
                      className="w-4 h-4 text-indigo-600 rounded mt-0.5"
                    />
                    <div>
                      <strong className="block text-slate-900 text-xs font-bold">Main SkillLinkr</strong>
                      <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">
                        Student discovery, networking &amp; collaboration
                      </span>
                    </div>
                  </label>

                  <label className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${formAcademicProjects ? "border-indigo-200 bg-indigo-50/40" : "border-slate-200 bg-slate-50"
                    }`}>
                    <input
                      type="checkbox"
                      checked={formAcademicProjects}
                      onChange={e => setFormAcademicProjects(e.target.checked)}
                      className="w-4 h-4 text-indigo-600 rounded mt-0.5"
                    />
                    <div>
                      <strong className="block text-slate-900 text-xs font-bold">Academic Projects (AMS)</strong>
                      <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">
                        Cycles, evaluations, rosters &amp; marking
                      </span>
                    </div>
                  </label>
                </div>

                {/* GRANULAR MAIN SKILLLINKR MODULES (Shown when Main SkillLinkr is enabled) */}
                {formGlobalAccess && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                      <div>
                        <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider block">
                          Main SkillLinkr Component Access
                        </span>
                        <span className="text-[10px] text-slate-500 block">
                          Configure separate permissions for Students and Faculty
                        </span>
                      </div>
                      {/* Role Switcher Tab */}
                      <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200 shadow-2xs self-start sm:self-auto">
                        <button
                          type="button"
                          onClick={() => setProvisionRoleTab("student")}
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                            provisionRoleTab === "student"
                              ? "bg-indigo-600 text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          🎓 Student Access
                        </button>
                        <button
                          type="button"
                          onClick={() => setProvisionRoleTab("faculty")}
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                            provisionRoleTab === "faculty"
                              ? "bg-indigo-600 text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          👨‍🏫 Faculty Access
                        </button>
                      </div>
                    </div>

                    {/* STUDENT ACCESS TAB */}
                    {provisionRoleTab === "student" && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-indigo-900">
                            Student Components &amp; Features
                          </span>
                          <div className="flex gap-2 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setStudentModules({
                                discover: true,
                                formTeams: true,
                                directChat: true,
                                anonymousChat: true,
                                swapMode: true,
                                rooms: true,
                                opportunities: true,
                                interCollege: true,
                                codingArena: true,
                                reputation: true,
                              })}
                              className="text-indigo-600 hover:underline font-semibold"
                            >
                              Select All
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => setStudentModules({
                                discover: false,
                                formTeams: false,
                                directChat: false,
                                anonymousChat: false,
                                swapMode: false,
                                rooms: false,
                                opportunities: false,
                                interCollege: false,
                                codingArena: false,
                                reputation: false,
                              })}
                              className="text-slate-500 hover:underline"
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.discover}
                              onChange={e => setStudentModules(m => ({ ...m, discover: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Discover</span>
                              <span className="text-[9px] text-slate-500 block">Student directory &amp; profiles</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.formTeams}
                              onChange={e => setStudentModules(m => ({ ...m, formTeams: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Form Teams</span>
                              <span className="text-[9px] text-slate-500 block">Hackathons &amp; project teams</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.anonymousChat}
                              onChange={e => setStudentModules(m => ({ ...m, anonymousChat: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Anonymous Chat</span>
                              <span className="text-[9px] text-slate-500 block">Encrypted private messaging</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.directChat}
                              onChange={e => setStudentModules(m => ({ ...m, directChat: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Direct Messaging</span>
                              <span className="text-[9px] text-slate-500 block">1-on-1 chats &amp; messaging</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.swapMode}
                              onChange={e => setStudentModules(m => ({ ...m, swapMode: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Swap Mode</span>
                              <span className="text-[9px] text-slate-500 block">Mutual hostel room &amp; section exchange</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.rooms}
                              onChange={e => setStudentModules(m => ({ ...m, rooms: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Rooms</span>
                              <span className="text-[9px] text-slate-500 block">Campus &amp; India national audio/text rooms</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.opportunities}
                              onChange={e => setStudentModules(m => ({ ...m, opportunities: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Opportunities</span>
                              <span className="text-[9px] text-slate-500 block">Hackathons, internships &amp; events</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.interCollege}
                              onChange={e => setStudentModules(m => ({ ...m, interCollege: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Inter-College Discovery</span>
                              <span className="text-[9px] text-slate-500 block">Connect with other universities</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.codingArena}
                              onChange={e => setStudentModules(m => ({ ...m, codingArena: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Coding Arena</span>
                              <span className="text-[9px] text-slate-500 block">Competitive programming &amp; battles</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={studentModules.reputation}
                              onChange={e => setStudentModules(m => ({ ...m, reputation: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Reputation &amp; Leaderboard</span>
                              <span className="text-[9px] text-slate-500 block">Campus points, badges &amp; rankings</span>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}

                    {/* FACULTY ACCESS TAB */}
                    {provisionRoleTab === "faculty" && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-indigo-900">
                            Faculty Components &amp; Features
                          </span>
                          <div className="flex gap-2 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setFacultyModules({
                                discover: true,
                                formTeams: true,
                                directChat: true,
                                anonymousChat: true,
                                rooms: true,
                                opportunities: true,
                                interCollege: true,
                                codingArena: true,
                                reputation: true,
                              })}
                              className="text-indigo-600 hover:underline font-semibold"
                            >
                              Select All
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => setFacultyModules({
                                discover: false,
                                formTeams: false,
                                directChat: false,
                                anonymousChat: false,
                                rooms: false,
                                opportunities: false,
                                interCollege: false,
                                codingArena: false,
                                reputation: false,
                              })}
                              className="text-slate-500 hover:underline"
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div className="p-2 bg-indigo-50/60 border border-indigo-100 rounded-lg text-[10px] text-indigo-800">
                          Configure which features faculty accounts can access. Leaving <strong>Anonymous Chat</strong> or <strong>Rooms</strong> unchecked keeps them hidden from all faculties of this university.
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={facultyModules.discover}
                              onChange={e => setFacultyModules(m => ({ ...m, discover: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Discover</span>
                              <span className="text-[9px] text-slate-500 block">Directory &amp; profile browsing</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={facultyModules.formTeams}
                              onChange={e => setFacultyModules(m => ({ ...m, formTeams: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Form Teams</span>
                              <span className="text-[9px] text-slate-500 block">Project teams &amp; mentorship</span>
                            </div>
                          </label>

                          <label className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer transition-colors ${
                            !facultyModules.anonymousChat ? "bg-amber-50/60 border border-amber-200/60" : "hover:bg-white"
                          }`}>
                            <input
                              type="checkbox"
                              checked={facultyModules.anonymousChat}
                              onChange={e => setFacultyModules(m => ({ ...m, anonymousChat: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Anonymous Chat</span>
                              <span className="text-[9px] text-slate-500 block">
                                {facultyModules.anonymousChat ? "Allowed for faculty" : "Disabled (Hidden from faculty)"}
                              </span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={facultyModules.directChat}
                              onChange={e => setFacultyModules(m => ({ ...m, directChat: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Direct Messaging</span>
                              <span className="text-[9px] text-slate-500 block">1-on-1 chats &amp; messaging</span>
                            </div>
                          </label>

                          <label className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer transition-colors ${
                            !facultyModules.rooms ? "bg-amber-50/60 border border-amber-200/60" : "hover:bg-white"
                          }`}>
                            <input
                              type="checkbox"
                              checked={facultyModules.rooms}
                              onChange={e => setFacultyModules(m => ({ ...m, rooms: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Rooms</span>
                              <span className="text-[9px] text-slate-500 block">
                                {facultyModules.rooms ? "Campus & India rooms allowed" : "Disabled (Hidden from faculty)"}
                              </span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={facultyModules.opportunities}
                              onChange={e => setFacultyModules(m => ({ ...m, opportunities: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Opportunities</span>
                              <span className="text-[9px] text-slate-500 block">Hackathons, internships &amp; events</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={facultyModules.interCollege}
                              onChange={e => setFacultyModules(m => ({ ...m, interCollege: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Inter-College Discovery</span>
                              <span className="text-[9px] text-slate-500 block">Connect with other universities</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={facultyModules.codingArena}
                              onChange={e => setFacultyModules(m => ({ ...m, codingArena: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Coding Arena</span>
                              <span className="text-[9px] text-slate-500 block">Competitive programming &amp; battles</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer transition-colors">
                            <input
                              type="checkbox"
                              checked={facultyModules.reputation}
                              onChange={e => setFacultyModules(m => ({ ...m, reputation: e.target.checked }))}
                              className="w-3.5 h-3.5 text-indigo-600 rounded"
                            />
                            <div>
                              <span className="font-semibold text-slate-800 text-[11px] block">Reputation &amp; Leaderboard</span>
                              <span className="text-[9px] text-slate-500 block">Campus points, badges &amp; rankings</span>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* SECTION: ACADEMIC ROOT ADMIN (Only shown if Academic Projects is checked) */}
              <div className="pt-2 border-t border-slate-100">
                <span className="font-bold text-slate-400 uppercase tracking-wider block mb-2">
                  4. Academic Administration
                </span>
                {formAcademicProjects ? (
                  <div className="p-3 bg-amber-50/50 border border-amber-200/60 rounded-xl space-y-1.5">
                    <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                      Academic Administrator Email *
                    </label>
                    <input
                      type="email"
                      required={formAcademicProjects}
                      value={formAdminEmail}
                      onChange={e => setFormAdminEmail(e.target.value)}
                      placeholder="e.g. registrar@kiit.ac.in or admin@kiit.local"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500 text-xs"
                    />
                    <span className="text-[10px] text-slate-500 block leading-tight">
                      Compulsory: Required for university academic cycle management, assigning departmental evaluators, and marks oversight.
                    </span>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 flex items-center gap-2">
                    <span className="text-emerald-600 font-bold">✓</span>
                    <span>No administrator email required. University access is configured for student collaboration modules only.</span>
                  </div>
                )}
              </div>

              {/* SECTION: INFRASTRUCTURE */}
              <div className="pt-2 border-t border-slate-100">
                <span className="font-bold text-slate-400 uppercase tracking-wider block mb-2">
                  5. Infrastructure
                </span>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Server className="w-4 h-4 text-slate-500" />
                    <div>
                      <strong className="text-slate-800 block">Deployment Architecture</strong>
                      <span className="text-[10px] text-slate-500">Multi-tenant shared database with row-level tenant isolation</span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 font-bold font-mono text-[10px] rounded-md border border-indigo-200">
                    SHARED_DB
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors flex items-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {submitting ? "Starting Provisioning..." : "Provision University"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JOB PROGRESS MODAL */}
      {jobProgress && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Server className="w-5 h-5 text-indigo-600" />
                  Tenant Provisioning Status
                </h3>
                <p className="text-xs text-slate-500 font-mono">Job ID: {jobProgress.id.slice(0, 8)}...</p>
              </div>
              <button
                onClick={() => { setJobProgress(null); setActiveJobId(null); }}
                className="text-slate-400 hover:text-slate-700 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-800">{jobProgress.request_payload?.universityName}</div>
                  <div className="text-[11px] text-slate-500 font-mono">Slug: {jobProgress.request_payload?.tenantSlug}</div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${jobProgress.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : jobProgress.status === "FAILED"
                      ? "bg-rose-50 text-rose-700 border border-rose-200"
                      : "bg-amber-50 text-amber-700 border border-amber-200"
                  }`}>
                  {jobProgress.status}
                </span>
              </div>

              {/* Progress Steps List */}
              <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs pr-1">
                {jobSteps.map(s => (
                  <div key={s.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-50/70 border border-slate-100">
                    <span className="font-medium text-slate-700">{s.step_name}</span>
                    <span className="flex items-center gap-1 font-mono text-[11px]">
                      {s.status === "COMPLETED" ? (
                        <CheckCircle className="w-4 h-4 text-emerald-500" />
                      ) : s.status === "FAILED" ? (
                        <XCircle className="w-4 h-4 text-rose-500" />
                      ) : (
                        <Loader2 className="w-4 h-4 text-amber-500 animate-spin" />
                      )}
                      <span className={s.status === "COMPLETED" ? "text-emerald-700" : s.status === "FAILED" ? "text-rose-700" : "text-amber-700"}>
                        {s.status}
                      </span>
                    </span>
                  </div>
                ))}
              </div>

              {jobProgress.status === "FAILED" && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    Provisioning Failed: {jobProgress.last_error_code}
                  </div>
                  <p className="text-[11px] text-rose-700">{jobProgress.last_error_message_safe}</p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              {jobProgress.status === "FAILED" && (
                <button
                  onClick={() => handleRetryJob(jobProgress.id)}
                  disabled={pollingJob}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition-colors"
                >
                  {pollingJob ? "Retrying..." : "Retry Provisioning"}
                </button>
              )}
              <button
                onClick={() => { setJobProgress(null); setActiveJobId(null); }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LAST DOMAIN CONFIRMATION MODAL */}
      {pendingDeactivation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center gap-3 text-amber-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-slate-900">Deactivate Last Domain?</h3>
            </div>
            <p className="text-xs text-slate-600">
              <strong>{pendingDeactivation.domain}</strong> is the only approved domain. Deactivating it will prevent all users from this university from accessing SkillLinkr until another domain is added.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setPendingDeactivation(null)}
                className="px-3 py-1.5 bg-slate-100 text-slate-700 font-semibold rounded-lg text-xs"
              >
                Cancel
              </button>
              <button
                onClick={() => executeDomainDeactivation(pendingDeactivation.domain)}
                className="px-3 py-1.5 bg-rose-600 text-white font-bold rounded-lg text-xs"
              >
                Confirm Deactivation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNIVERSITY OFFBOARDING & INFRASTRUCTURE COST TERMINATION MODAL (PHASE 9) */}
      {showOffboardModal && offboardingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl border border-slate-200 my-8">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-50 text-amber-700 rounded-xl border border-amber-200">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">University Offboarding & Cost Termination</h3>
                  <p className="text-xs text-slate-500">
                    5-Stage Lifecycle Governance • {offboardingTarget.name} ({offboardingTarget.code})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowOffboardModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {offboardingLoading ? (
              <div className="py-12 flex flex-col items-center justify-center text-slate-500 space-y-2">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                <span className="text-xs">Loading offboarding lifecycle state...</span>
              </div>
            ) : (
              <div className="space-y-5">
                {/* 5-Stage Stepper */}
                <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                    Lifecycle Pipeline Stages
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 text-center text-[10px] font-bold">
                    {['ACTIVE', 'SUSPENDED', 'CONTRACT_ENDED', 'ARCHIVING', 'DECOMMISSIONED'].map((st) => {
                      const currentStage = offboardingDetails?.record?.stage || 'ACTIVE';
                      const isCurrent = currentStage === st;
                      return (
                        <div
                          key={st}
                          className={`p-2 rounded-lg border transition-all ${isCurrent
                              ? 'bg-amber-600 text-white border-amber-700 shadow-sm'
                              : 'bg-white text-slate-600 border-slate-200'
                            }`}
                        >
                          <div>{st.replace('_', ' ')}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Cost Decay & Savings Card */}
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                      <DollarSign className="w-4 h-4 text-emerald-600" />
                      Infrastructure Cost Decay Matrix
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                      [TARGET / ESTIMATED]
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-3 pt-1">
                    <div className="bg-white p-3 rounded-lg border border-emerald-100">
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">Baseline Cost</div>
                      <div className="text-base font-bold text-slate-900 mt-0.5">
                        ${offboardingDetails?.costDecay?.monthlyCostPriorUsd?.toFixed(2) || '135.00'}/mo
                      </div>
                      <div className="text-[10px] text-slate-400">₹11,340 / month</div>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-emerald-100">
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">Current Cost</div>
                      <div className="text-base font-bold text-emerald-700 mt-0.5">
                        ${offboardingDetails?.costDecay?.monthlyCostCurrentUsd?.toFixed(2) || '135.00'}/mo
                      </div>
                      <div className="text-[10px] text-emerald-600">
                        {offboardingDetails?.costDecay?.decayPercentage || 0}% cost decay
                      </div>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-emerald-100">
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">Recurring Savings</div>
                      <div className="text-base font-bold text-indigo-700 mt-0.5">
                        ${offboardingDetails?.costDecay?.monthlySavingsUsd?.toFixed(2) || '0.00'}/mo
                      </div>
                      <div className="text-[10px] text-indigo-600">
                        ₹{(offboardingDetails?.costDecay?.monthlySavingsInr || 0).toLocaleString()} / month
                      </div>
                    </div>
                  </div>
                </div>

                {/* State-Specific Governance Actions */}
                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-700">Governance Controls</div>

                  {(!offboardingDetails?.record || offboardingDetails?.record?.stage === 'ACTIVE') && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-amber-900">Stage 2: Suspend Institution</div>
                        <div className="text-[11px] text-amber-700">
                          Applies write-freeze, invalidates student/faculty sessions, and retains live DB/storage for renegotiation.
                        </div>
                      </div>
                      <button
                        disabled={offboardingActionLoading}
                        onClick={() => handleOffboardAction('INITIATE', { reason: 'Contract Expiration' })}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold shrink-0 disabled:opacity-50"
                      >
                        {offboardingActionLoading ? 'Suspending...' : 'Suspend University'}
                      </button>
                    </div>
                  )}

                  {offboardingDetails?.record?.stage === 'SUSPENDED' && (
                    <div className="space-y-2">
                      <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between">
                        <div>
                          <div className="text-xs font-bold text-blue-900">Stage 3: End Contract (Start 30d Grace Period)</div>
                          <div className="text-[11px] text-blue-700">
                            Prepares institutional data export package and opens 30-day handover grace period.
                          </div>
                        </div>
                        <button
                          disabled={offboardingActionLoading}
                          onClick={() => handleOffboardAction('ADVANCE_STAGE', { nextStage: 'CONTRACT_ENDED' })}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shrink-0 disabled:opacity-50"
                        >
                          End Contract
                        </button>
                      </div>
                      <button
                        disabled={offboardingActionLoading}
                        onClick={() => handleOffboardAction('REACTIVATE')}
                        className="text-xs text-slate-600 underline hover:text-slate-900 font-medium"
                      >
                        Cancel offboarding & reactivate university
                      </button>
                    </div>
                  )}

                  {offboardingDetails?.record?.stage === 'CONTRACT_ENDED' && (
                    <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl space-y-3">
                      <div className="text-xs font-bold text-indigo-900">Stage 3 Handover Controls</div>
                      <div className="flex gap-2">
                        <button
                          disabled={offboardingActionLoading}
                          onClick={() => handleOffboardAction('GENERATE_COLD_ARCHIVE', { archiveType: 'COMPREHENSIVE_EXPORT' })}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                        >
                          Generate Cold Archive
                        </button>
                        <button
                          disabled={offboardingActionLoading}
                          onClick={() => handleOffboardAction('ADVANCE_STAGE', { nextStage: 'ARCHIVING' })}
                          className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                        >
                          Advance to Archiving (Stage 4)
                        </button>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="email"
                          placeholder="Registrar Email (for handover link)"
                          value={registrarEmailInput}
                          onChange={(e) => setRegistrarEmailInput(e.target.value)}
                          className="px-2.5 py-1 text-xs border border-indigo-200 rounded-lg flex-1 bg-white"
                        />
                        <button
                          disabled={offboardingActionLoading || !registrarEmailInput}
                          onClick={() => handleOffboardAction('ISSUE_HANDOVER_LINK', { registrarEmail: registrarEmailInput })}
                          className="px-2.5 py-1 bg-slate-800 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                        >
                          Send Handover
                        </button>
                      </div>
                    </div>
                  )}

                  {offboardingDetails?.record?.stage === 'ARCHIVING' && (
                    <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-purple-900">Stage 5: Teardown & Complete Decommissioning</div>
                        <div className="text-[11px] text-purple-700">
                          Deletes Cloudflare DNS hostnames, drops active compute, purges storage target. Cost drops to $0.00/mo.
                        </div>
                      </div>
                      <button
                        disabled={offboardingActionLoading}
                        onClick={() => handleOffboardAction('COMPLETE_DECOMMISSION')}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shrink-0 disabled:opacity-50"
                      >
                        Decommission Infrastructure
                      </button>
                    </div>
                  )}

                  {offboardingDetails?.record?.stage === 'DECOMMISSIONED' && (
                    <div className="p-4 bg-slate-100 border border-slate-200 rounded-xl text-center space-y-1">
                      <div className="text-xs font-bold text-slate-800">University Completely Decommissioned</div>
                      <div className="text-[11px] text-slate-500">
                        All cloud infrastructure terminated. Zero recurring cloud expense ($0.00/month). Statutory 7-year cold archive registered.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                onClick={() => setShowOffboardModal(false)}
                className="px-4 py-2 bg-slate-100 text-slate-700 font-semibold rounded-lg text-xs hover:bg-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACCESS & FEATURE ENTITLEMENTS MODAL */}
      {accessModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-indigo-400" />
                  <h3 className="font-bold text-base">Edit Domain Feature Access</h3>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  {accessModalTarget.name} &bull; <span className="font-mono text-indigo-300 font-bold">{(accessModalTarget.domains || []).map(d => d.domain).join(", ")}</span>
                </p>
              </div>
              <button
                onClick={() => setAccessModalTarget(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              {loadingEntitlements ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3">
                  <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
                  <span className="text-xs text-slate-500 font-medium">Loading domain feature entitlements...</span>
                </div>
              ) : (
                <>
                  {/* Role Selector Tabs */}
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setAccessRoleTab("student")}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          accessRoleTab === "student"
                            ? "bg-white text-indigo-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        🎓 Student Permissions
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccessRoleTab("faculty")}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          accessRoleTab === "faculty"
                            ? "bg-white text-indigo-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        👨‍🏫 Faculty Permissions
                      </button>
                    </div>

                    <div className="flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          if (accessRoleTab === "student") {
                            setStudentAccessEntitlements({
                              DISCOVER: true,
                              DIRECT_CHAT: true,
                              ANONYMOUS_CHAT: true,
                              OPPORTUNITIES: true,
                              NON_ACADEMIC_TEAMS: true,
                              SWAP_MODE: true,
                              ROOM_SWAP: true,
                              INTER_COLLEGE_DISCOVERY: true,
                              CODING_ARENA: true,
                              REPUTATION_LEADERBOARD: true,
                            });
                          } else {
                            setFacultyAccessEntitlements({
                              DISCOVER: true,
                              DIRECT_CHAT: true,
                              ANONYMOUS_CHAT: true,
                              OPPORTUNITIES: true,
                              NON_ACADEMIC_TEAMS: true,
                              ROOM_SWAP: true,
                              INTER_COLLEGE_DISCOVERY: true,
                              CODING_ARENA: true,
                              REPUTATION_LEADERBOARD: true,
                            });
                          }
                        }}
                        className="text-xs text-indigo-600 font-bold hover:underline"
                      >
                        Enable All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (accessRoleTab === "student") {
                            setStudentAccessEntitlements({
                              DISCOVER: false,
                              DIRECT_CHAT: false,
                              ANONYMOUS_CHAT: false,
                              OPPORTUNITIES: false,
                              NON_ACADEMIC_TEAMS: false,
                              SWAP_MODE: false,
                              ROOM_SWAP: false,
                              INTER_COLLEGE_DISCOVERY: false,
                              CODING_ARENA: false,
                              REPUTATION_LEADERBOARD: false,
                            });
                          } else {
                            setFacultyAccessEntitlements({
                              DISCOVER: false,
                              DIRECT_CHAT: false,
                              ANONYMOUS_CHAT: false,
                              OPPORTUNITIES: false,
                              NON_ACADEMIC_TEAMS: false,
                              ROOM_SWAP: false,
                              INTER_COLLEGE_DISCOVERY: false,
                              CODING_ARENA: false,
                              REPUTATION_LEADERBOARD: false,
                            });
                          }
                        }}
                        className="text-xs text-slate-500 hover:underline"
                      >
                        Disable All
                      </button>
                    </div>
                  </div>

                  {/* STUDENT TAB */}
                  {accessRoleTab === "student" && (
                    <div className="space-y-3">
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">Student Collaboration Modules</span>
                        <span className="text-[11px] text-slate-500 block">Control what students with this domain can access in Main SkillLinkr</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                          { key: "DISCOVER", label: "Discover", desc: "Student directory & profile browsing" },
                          { key: "DIRECT_CHAT", label: "Direct Messaging", desc: "1-on-1 private chat & messaging" },
                          { key: "ANONYMOUS_CHAT", label: "Anonymous Chat", desc: "Encrypted anonymous conversation" },
                          { key: "SWAP_MODE", label: "Swap Mode", desc: "Mutual hostel room & academic section exchange" },
                          { key: "ROOM_SWAP", label: "Rooms", desc: "Campus & India national audio/text rooms" },
                          { key: "NON_ACADEMIC_TEAMS", label: "Form Teams", desc: "Hackathon & project teammate finding" },
                          { key: "OPPORTUNITIES", label: "Opportunities", desc: "Hackathons, internships & events" },
                          { key: "INTER_COLLEGE_DISCOVERY", label: "Inter-College Discovery", desc: "Connect with other verified universities" },
                          { key: "CODING_ARENA", label: "Coding Arena", desc: "LeetCode-style competitive arena" },
                          { key: "REPUTATION_LEADERBOARD", label: "Reputation & Ranks", desc: "Campus leaderboards & points" },
                        ].map(f => {
                          const enabled = Boolean(studentAccessEntitlements[f.key]);
                          return (
                            <label
                              key={f.key}
                              className={`flex items-start gap-2.5 p-3 rounded-xl border transition-all cursor-pointer select-none ${enabled
                                  ? "bg-indigo-50/50 border-indigo-200 text-slate-800 shadow-2xs"
                                  : "bg-slate-50/70 border-slate-200 text-slate-400 opacity-70"
                                }`}
                            >
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={e => setStudentAccessEntitlements(prev => ({ ...prev, [f.key]: e.target.checked }))}
                                className="w-4 h-4 mt-0.5 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                              />
                              <div className="min-w-0 flex-1">
                                <span className="font-bold text-xs block leading-tight">{f.label}</span>
                                <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">{f.desc}</span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* FACULTY TAB */}
                  {accessRoleTab === "faculty" && (
                    <div className="space-y-3">
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">Faculty Feature Access</span>
                        <span className="text-[11px] text-slate-500 block">
                          Toggle which features faculty can access in Main SkillLinkr (e.g. disable Anonymous Chat or Rooms)
                        </span>
                      </div>

                      <div className="p-2.5 bg-indigo-50/70 border border-indigo-100 rounded-xl text-[11px] text-indigo-900 leading-relaxed">
                        If <strong>Anonymous Chat</strong> or <strong>Rooms</strong> is disabled here, both Campus and India rooms will be completely hidden from the sidebar and messaging hub for all faculty members of {accessModalTarget.name}.
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                          { key: "DISCOVER", label: "Discover", desc: "Directory & profile browsing" },
                          { key: "DIRECT_CHAT", label: "Direct Messaging", desc: "1-on-1 private chat & messaging" },
                          { key: "ANONYMOUS_CHAT", label: "Anonymous Chat", desc: facultyAccessEntitlements.ANONYMOUS_CHAT ? "Allowed for faculty" : "Disabled (Hidden from all faculties)" },
                          { key: "ROOM_SWAP", label: "Rooms", desc: facultyAccessEntitlements.ROOM_SWAP ? "Campus & India rooms allowed" : "Disabled (Hidden from all faculties)" },
                          { key: "NON_ACADEMIC_TEAMS", label: "Form Teams", desc: "Hackathon & project teams" },
                          { key: "OPPORTUNITIES", label: "Opportunities", desc: "Hackathons, internships & events" },
                          { key: "INTER_COLLEGE_DISCOVERY", label: "Inter-College Discovery", desc: "Connect with other verified universities" },
                          { key: "CODING_ARENA", label: "Coding Arena", desc: "LeetCode-style competitive arena" },
                          { key: "REPUTATION_LEADERBOARD", label: "Reputation & Ranks", desc: "Campus leaderboards & points" },
                        ].map(f => {
                          const enabled = Boolean(facultyAccessEntitlements[f.key]);
                          const isRestrictedTarget = (f.key === "ANONYMOUS_CHAT" || f.key === "ROOM_SWAP") && !enabled;
                          return (
                            <label
                              key={f.key}
                              className={`flex items-start gap-2.5 p-3 rounded-xl border transition-all cursor-pointer select-none ${
                                isRestrictedTarget
                                  ? "bg-amber-50/60 border-amber-200 text-slate-700"
                                  : enabled
                                  ? "bg-indigo-50/50 border-indigo-200 text-slate-800 shadow-2xs"
                                  : "bg-slate-50/70 border-slate-200 text-slate-400 opacity-70"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={e => setFacultyAccessEntitlements(prev => ({ ...prev, [f.key]: e.target.checked }))}
                                className="w-4 h-4 mt-0.5 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                              />
                              <div className="min-w-0 flex-1">
                                <span className="font-bold text-xs block leading-tight">{f.label}</span>
                                <span className={`text-[10px] block leading-tight mt-0.5 ${
                                  isRestrictedTarget ? "text-amber-800 font-semibold" : "text-slate-500"
                                }`}>{f.desc}</span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setAccessModalTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveAccessEntitlements}
                disabled={savingEntitlements || loadingEntitlements}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-sm disabled:opacity-50"
              >
                {savingEntitlements && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save Access Settings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
