// Local Development In-Memory & Fallback Store for SkillLinkr AMS
// Provides resilience when local Supabase containers are offline or starting from scratch.
import { SharedDevStore } from "./dev-accounts-store";

export interface LocalUniversity {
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

export interface LocalTenant {
  id: string;
  slug: string;
  institution_id: string;
  status: string;
  global_access_enabled: boolean;
  academic_projects_enabled: boolean;
  deployment_mode: string;
  entitlements?: Record<string, boolean>;
  created_at: string;
}

export interface LocalHostname {
  id: string;
  tenant_id: string;
  hostname: string;
  type: string;
  is_primary: boolean;
  status: string;
  created_at: string;
}

export interface LocalAdminAssignment {
  id: string;
  auth_user_id: string;
  institution_id: string | null;
  email: string;
  name: string;
  position?: string;
  contact_no?: string;
  status: string;
  created_at: string;
}

const DEFAULT_KIIT_ENTITLEMENTS: Record<string, any> = {
  DISCOVER: true,
  DIRECT_MESSAGING: true,
  DIRECT_CHAT: true,
  ANONYMOUS_CHAT: true,
  SWAP_MODE: true,
  HOSTEL_SWAP: true,
  SECTION_SWAP: true,
  ROOM_SWAP: true,
  ROOMS: true,
  CAMPUS_ROOMS: true,
  INDIA_ROOMS: true,
  FORM_TEAMS: true,
  NON_ACADEMIC_TEAMS: true,
  OPPORTUNITIES: true,
  INTER_COLLEGE: true,
  INTER_COLLEGE_DISCOVERY: true,
  CODING_ARENA: false,
  REPUTATION: true,
  REPUTATION_LEADERBOARD: true,
  ACADEMIC_PROJECTS: true,
  GLOBAL_ACCESS: true,
  student: {
    DISCOVER: true,
    FORM_TEAMS: true,
    NON_ACADEMIC_TEAMS: true,
    DIRECT_CHAT: true,
    DIRECT_MESSAGING: true,
    ANONYMOUS_CHAT: true,
    SWAP_MODE: true,
    HOSTEL_SWAP: true,
    SECTION_SWAP: true,
    ROOM_SWAP: true,
    ROOMS: true,
    CAMPUS_ROOMS: true,
    INDIA_ROOMS: true,
    OPPORTUNITIES: true,
    INTER_COLLEGE: true,
    INTER_COLLEGE_DISCOVERY: true,
    CODING_ARENA: false,
    REPUTATION: true,
    REPUTATION_LEADERBOARD: true,
  },
  faculty: {
    DISCOVER: true,
    FORM_TEAMS: true,
    NON_ACADEMIC_TEAMS: true,
    DIRECT_CHAT: true,
    DIRECT_MESSAGING: true,
    ANONYMOUS_CHAT: false,
    SWAP_MODE: false,
    HOSTEL_SWAP: false,
    SECTION_SWAP: false,
    ROOM_SWAP: false,
    ROOMS: false,
    CAMPUS_ROOMS: false,
    INDIA_ROOMS: false,
    OPPORTUNITIES: true,
    INTER_COLLEGE: true,
    INTER_COLLEGE_DISCOVERY: true,
    CODING_ARENA: true,
    REPUTATION: true,
    REPUTATION_LEADERBOARD: true,
  }
};

const DEFAULT_UNIVERSITIES: LocalUniversity[] = [
  {
    id: "univ-kiit-001",
    code: "KIIT",
    name: "Kalinga Institute of Industrial Technology",
    short_name: "KIIT",
    city: "Bhubaneswar",
    state: "Odisha",
    country: "India",
    website: "https://kiit.ac.in/",
    status: "active",
    main_sync_status: "SYNCED",
    created_at: new Date().toISOString(),
    domains: [
      {
        id: "dom-kiit-001",
        domain: "kiit.ac.in",
        active: true,
        is_primary: true
      }
    ],
    entitlements: { ...DEFAULT_KIIT_ENTITLEMENTS }
  }
];

const DEFAULT_TENANTS: LocalTenant[] = [
  {
    id: "tenant-kiit-001",
    slug: "kiit",
    institution_id: "univ-kiit-001",
    status: "ACTIVE",
    global_access_enabled: true,
    academic_projects_enabled: true,
    deployment_mode: "SHARED_DB",
    entitlements: { ...DEFAULT_KIIT_ENTITLEMENTS },
    created_at: new Date().toISOString()
  }
];

const DEFAULT_HOSTNAMES: LocalHostname[] = [
  {
    id: "host-kiit-001",
    tenant_id: "tenant-kiit-001",
    hostname: "kiit.skilllinkr.com",
    type: "DEFAULT",
    is_primary: true,
    status: "ACTIVE",
    created_at: new Date().toISOString()
  }
];

const DEFAULT_ADMINS: LocalAdminAssignment[] = [
  {
    id: "admin-super-001",
    auth_user_id: "00000000-0000-0000-0000-000000000001",
    institution_id: null,
    email: "admin@skilllinkr.com",
    name: "Global Super Administrator",
    position: "Platform Super Admin",
    status: "active",
    created_at: new Date().toISOString()
  },
  {
    id: "admin-super-002",
    auth_user_id: "00000000-0000-0000-0000-000000000002",
    institution_id: null,
    email: "admin@kiit.local",
    name: "Local Super Administrator",
    position: "Platform Administrator",
    status: "active",
    created_at: new Date().toISOString()
  },
  {
    id: "admin-super-003",
    auth_user_id: "00000000-0000-0000-0000-000000000003",
    institution_id: "univ-kiit-001",
    email: "admin@kiit.ac.in",
    name: "KIIT Administrator",
    position: "Institution Administrator",
    status: "active",
    created_at: new Date().toISOString()
  }
];

const DEFAULT_CYCLES: any[] = [
  {
    id: "cycle-kiit-2026-f",
    institution_id: "univ-kiit-001",
    name: "Fall 2026 Capstone & Major Projects",
    status: "active",
    academic_module: "Major Project",
    academic_period: "Fall 2026",
    start_date: "2026-08-01",
    end_date: "2026-12-15",
    owner_admin_id: "admin-super-003",
    created_by_admin_id: "admin-super-003",
    created_by_admin_email: "admin@kiit.ac.in",
    participation_mode: "TEAM",
    min_team_size: 2,
    max_team_size: 4,
    isReadOnly: false,
    created_at: new Date().toISOString()
  },
  {
    id: "cycle-kiit-2026-s",
    institution_id: "univ-kiit-001",
    name: "Spring 2026 Mini-Projects & Research",
    status: "active",
    academic_module: "Minor Project",
    academic_period: "Spring 2026",
    start_date: "2026-01-10",
    end_date: "2026-05-20",
    owner_admin_id: "admin-super-003",
    created_by_admin_id: "admin-super-003",
    created_by_admin_email: "admin@kiit.ac.in",
    participation_mode: "INDIVIDUAL_OR_TEAM",
    min_team_size: 1,
    max_team_size: 3,
    isReadOnly: false,
    created_at: new Date().toISOString()
  }
];

const DEFAULT_ROSTER_REQUESTS: any[] = [
  {
    id: "req-roster-001",
    institution_id: "univ-kiit-001",
    cycle_id: "cycle-kiit-2026-f",
    team_name: "Quantum Leapers",
    project_id_code: "PRJ-KIIT-CSE-01",
    cycle_name: "Fall 2026 Capstone & Major Projects",
    is_cycle_creator: true,
    requested_by_email: "lead.student@kiit.ac.in",
    target_student_email: "rahul.s@kiit.ac.in",
    replacement_student_email: "priya.k@kiit.ac.in",
    request_type: "REPLACE",
    reason: "Inter-department specialization transfer",
    status: "pending",
    created_at: new Date().toISOString()
  }
];

const DEFAULT_SCHEMES: any[] = [
  {
    id: "scheme-kiit-001",
    cycle_id: "cycle-kiit-2026-f",
    institution_id: "univ-kiit-001",
    name: "Mid-Term Project Evaluation Scheme",
    total_marks: 50,
    status: "published",
    created_at: new Date().toISOString(),
    academic_evaluation_criteria: [
      { id: "c-1", name: "Architecture & System Design", max_marks: 20, applicable_to: "supervisor", allow_supervisor: true, allow_evaluator: false },
      { id: "c-2", name: "Implementation Milestone", max_marks: 20, applicable_to: "supervisor", allow_supervisor: true, allow_evaluator: false },
      { id: "c-3", name: "Presentation & Defense", max_marks: 10, applicable_to: "evaluator", allow_supervisor: false, allow_evaluator: true }
    ]
  },
  {
    id: "scheme-kiit-002",
    cycle_id: "cycle-kiit-2026-f",
    institution_id: "univ-kiit-001",
    name: "Final Capstone Evaluation Scheme",
    total_marks: 100,
    status: "draft",
    created_at: new Date().toISOString(),
    academic_evaluation_criteria: [
      { id: "c-4", name: "Code Quality & Documentation", max_marks: 40, applicable_to: "supervisor", allow_supervisor: true, allow_evaluator: false },
      { id: "c-5", name: "Innovation & Practical Impact", max_marks: 30, applicable_to: "both", allow_supervisor: true, allow_evaluator: true },
      { id: "c-6", name: "Oral Viva & Q&A", max_marks: 30, applicable_to: "evaluator", allow_supervisor: false, allow_evaluator: true }
    ]
  }
];

const DEFAULT_ALLOCATIONS: any[] = [
  {
    id: "alloc-kiit-001",
    project_id_code: "PRJ-KIIT-CSE-01",
    cycle_id: "cycle-kiit-2026-f",
    academic_cycles: { id: "cycle-kiit-2026-f", name: "Fall 2026 Capstone & Major Projects", status: "active" },
    institution_id: "univ-kiit-001",
    faculty_id: "fac-001",
    main_team_id: "team-001",
    team_name_snapshot: "AI Health Assistants",
    team_lead_external_user_id: "lead.student@kiit.ac.in",
    project_domain: "Machine Learning & Healthcare",
    status: "allocated",
    allocated_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    academic_project_evaluations: [],
    academic_project_rosters: [
      {
        id: "roster-001",
        version: 1,
        academic_project_roster_members: [
          { id: "m-1", student_id: "lead.student@kiit.ac.in", role: "LEAD", external_users: { id: "lead.student@kiit.ac.in", verified_email: "lead.student@kiit.ac.in" } },
          { id: "m-2", student_id: "rahul.s@kiit.ac.in", role: "MEMBER", external_users: { id: "rahul.s@kiit.ac.in", verified_email: "rahul.s@kiit.ac.in" } }
        ]
      }
    ]
  },
  {
    id: "alloc-kiit-002",
    project_id_code: "PRJ-KIIT-CSE-02",
    cycle_id: "cycle-kiit-2026-f",
    academic_cycles: { id: "cycle-kiit-2026-f", name: "Fall 2026 Capstone & Major Projects", status: "active" },
    institution_id: "univ-kiit-001",
    faculty_id: "fac-002",
    main_team_id: "team-002",
    team_name_snapshot: "Autonomous Drone Swarm",
    team_lead_external_user_id: "drone.lead@kiit.ac.in",
    project_domain: "Robotics & Embedded Systems",
    status: "allocated",
    allocated_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    academic_project_evaluations: [],
    academic_project_rosters: [
      {
        id: "roster-002",
        version: 1,
        academic_project_roster_members: [
          { id: "m-3", student_id: "drone.lead@kiit.ac.in", role: "LEAD", external_users: { id: "drone.lead@kiit.ac.in", verified_email: "drone.lead@kiit.ac.in" } }
        ]
      }
    ]
  }
];

const DEFAULT_KIIT_USERS: any[] = [
  {
    faculty_id: "2222@kiit.ac.in",
    verified_email: "2222@kiit.ac.in",
    user_type: "student",
    first_name: "Rohan",
    last_name: "Sharma",
    full_name: "Rohan Sharma",
    department: "Computer Science",
    designation: "Student",
    status: "active",
    computedStatus: "active",
    faculty_verifications: [],
    onboarding_completed: true,
    account_origin: "admin",
    must_change_password: false
  },
  {
    faculty_id: "facc14444@kiit.ac.in",
    verified_email: "facc14444@kiit.ac.in",
    user_type: "faculty",
    first_name: "Dr. Ananya",
    last_name: "Rath",
    full_name: "Dr. Ananya Rath",
    department: "School of Computer Engineering",
    designation: "Associate Professor",
    status: "active",
    computedStatus: "active",
    faculty_verifications: [{ status: "verified", review_reason: "Auto-verified (Added by AMS)" }],
    onboarding_completed: true,
    account_origin: "ams",
    must_change_password: false
  },
  {
    faculty_id: "faculty_test1@kiit.ac.in",
    verified_email: "faculty_test1@kiit.ac.in",
    user_type: "faculty",
    first_name: "Dr. Suresh",
    last_name: "Mohapatra",
    full_name: "Dr. Suresh Mohapatra",
    department: "Computer Science & Engineering",
    designation: "Professor & Senior Guide",
    status: "active",
    computedStatus: "active",
    faculty_verifications: [{ status: "verified", review_reason: "Auto-verified (Added by AMS)" }],
    onboarding_completed: true,
    account_origin: "ams",
    must_change_password: false
  },
  {
    faculty_id: "facc111@kiit.ac.in",
    verified_email: "facc111@kiit.ac.in",
    user_type: "faculty",
    first_name: "facc111",
    last_name: "",
    full_name: "facc111",
    department: "Computer Science",
    designation: "Faculty Member",
    status: "active",
    computedStatus: "active",
    faculty_verifications: [{ status: "verified", review_reason: "Approved by Academic Admin" }],
    onboarding_completed: true,
    account_origin: "self",
    must_change_password: false
  },
  {
    faculty_id: "faculty.self@kiit.ac.in",
    verified_email: "faculty.self@kiit.ac.in",
    user_type: "faculty",
    first_name: "Prof. Rajesh",
    last_name: "Verma",
    full_name: "Prof. Rajesh Verma",
    department: "Information Technology",
    designation: "Assistant Professor",
    status: "active",
    computedStatus: "active",
    faculty_verifications: [{ status: "pending", review_reason: "Awaiting Dean Approval" }],
    onboarding_completed: true,
    account_origin: "self",
    must_change_password: false
  },
  {
    faculty_id: "lead.student@kiit.ac.in",
    verified_email: "lead.student@kiit.ac.in",
    user_type: "student",
    first_name: "Aditya",
    last_name: "Mishra",
    full_name: "Aditya Mishra",
    department: "Computer Science & Engineering",
    designation: "Capstone Lead",
    status: "active",
    computedStatus: "active",
    faculty_verifications: [],
    onboarding_completed: true,
    account_origin: "self",
    must_change_password: false
  },
  {
    faculty_id: "student_test1@kiit.ac.in",
    verified_email: "student_test1@kiit.ac.in",
    user_type: "student",
    first_name: "Pooja",
    last_name: "Patnaik",
    full_name: "Pooja Patnaik",
    department: "Computer Science & Engineering",
    designation: "Final Year Student",
    status: "active",
    computedStatus: "active",
    faculty_verifications: [],
    onboarding_completed: true,
    account_origin: "self",
    must_change_password: false
  },
  {
    faculty_id: "new_student@kiit.ac.in",
    verified_email: "new_student@kiit.ac.in",
    user_type: "student",
    first_name: "Vikram",
    last_name: "Das",
    full_name: "Vikram Das",
    department: "Computer Science & Engineering",
    designation: "Student",
    status: "active",
    computedStatus: "pending",
    faculty_verifications: [],
    onboarding_completed: false,
    account_origin: "ams",
    must_change_password: true
  },
  {
    faculty_id: "admin@kiit.ac.in",
    verified_email: "admin@kiit.ac.in",
    user_type: "admin",
    first_name: "KIIT",
    last_name: "Academic Dean",
    full_name: "KIIT Academic Administration",
    department: "Academic Governance Office",
    designation: "Institutional Admin",
    status: "active",
    computedStatus: "active",
    faculty_verifications: [],
    onboarding_completed: true,
    account_origin: "ams",
    must_change_password: false
  }
];

class LocalDevStore {
  private universities: LocalUniversity[] = [...DEFAULT_UNIVERSITIES];
  private tenants: LocalTenant[] = [...DEFAULT_TENANTS];
  private hostnames: LocalHostname[] = [...DEFAULT_HOSTNAMES];
  private admins: LocalAdminAssignment[] = [...DEFAULT_ADMINS];
  private cycles: any[] = [...DEFAULT_CYCLES];
  private rosterRequests: any[] = [];
  private schemes: any[] = [];
  private allocations: any[] = [];
  private studentEligibility: any[] = [];
  private facultyEligibility: any[] = [];
  private editWindows: any[] = [];
  private users: Map<string, any[]> = new Map([
    ["univ-kiit-001", [...DEFAULT_KIIT_USERS]],
    ["kiit", [...DEFAULT_KIIT_USERS]],
    ["kiit.ac.in", [...DEFAULT_KIIT_USERS]]
  ]);
  private auditLogs: any[] = [];
  private offboarding: Map<string, any> = new Map();
  private entitlementsStore: Map<string, Record<string, any>> = new Map([
    ["univ-kiit-001", { ...DEFAULT_KIIT_ENTITLEMENTS }],
    ["kiit", { ...DEFAULT_KIIT_ENTITLEMENTS }],
    ["kiit.ac.in", { ...DEFAULT_KIIT_ENTITLEMENTS }]
  ]);

  constructor() {
    this.ensureInit();
  }

  ensureInit() {
    if (!this.universities || this.universities.length === 0) this.universities = [...DEFAULT_UNIVERSITIES];
    if (!this.tenants || this.tenants.length === 0) this.tenants = [...DEFAULT_TENANTS];
    if (!this.hostnames || this.hostnames.length === 0) this.hostnames = [...DEFAULT_HOSTNAMES];
    if (!this.admins || this.admins.length === 0) this.admins = [...DEFAULT_ADMINS];
    if (!this.cycles || this.cycles.length === 0) this.cycles = [...DEFAULT_CYCLES];
    if (!this.rosterRequests) this.rosterRequests = [];
    this.rosterRequests = this.rosterRequests.filter(r => !DEFAULT_ROSTER_REQUESTS.some(demo => demo.id === r.id));
    if (!this.schemes) this.schemes = [];
    this.schemes = this.schemes.filter(r => !DEFAULT_SCHEMES.some(demo => demo.id === r.id));
    if (!this.allocations) this.allocations = [];
    this.allocations = this.allocations.filter(r => !DEFAULT_ALLOCATIONS.some(demo => demo.id === r.id));
    const mergePersisted = (current: any[], collection: string) => {
      const persisted = SharedDevStore.getAmsCollection(collection);
      const byId = new Map(current.map((record: any) => [record.id, record]));
      for (const record of persisted) {
        byId.set(record.id, { ...(byId.get(record.id) || {}), ...record });
      }
      const merged = Array.from(byId.values());
      if (persisted.length === 0 && merged.length > 0) {
        SharedDevStore.setAmsCollection(collection, merged);
      }
      return merged;
    };
    this.cycles = mergePersisted(this.cycles, "cycles");
    this.schemes = mergePersisted(this.schemes, "schemes");
    this.allocations = mergePersisted(this.allocations || [], "academic_project_allocations");
    this.facultyEligibility = SharedDevStore.getAmsCollection("facultyEligibility");
    this.studentEligibility = mergePersisted(this.studentEligibility || [], "studentEligibility");
    this.editWindows = mergePersisted(this.editWindows || [], "editWindows");
    if (!this.offboarding) this.offboarding = new Map();
    if (!this.entitlementsStore) {
      this.entitlementsStore = new Map([
        ["univ-kiit-001", { ...DEFAULT_KIIT_ENTITLEMENTS }],
        ["kiit", { ...DEFAULT_KIIT_ENTITLEMENTS }],
        ["kiit.ac.in", { ...DEFAULT_KIIT_ENTITLEMENTS }]
      ]);
    }
    if (!this.users) {
      this.users = new Map([
        ["univ-kiit-001", [...DEFAULT_KIIT_USERS]],
        ["kiit", [...DEFAULT_KIIT_USERS]],
        ["kiit.ac.in", [...DEFAULT_KIIT_USERS]]
      ]);
    } else {
      for (const key of ["univ-kiit-001", "kiit", "kiit.ac.in"]) {
        const current = this.users.get(key) || [];
        const user2222 = current.find((u: any) => (u.verified_email || '').toLowerCase() === '2222@kiit.ac.in');
        if (user2222) {
          user2222.full_name = (user2222.full_name === '2222' || !user2222.full_name) ? 'Rohan Sharma' : user2222.full_name;
          user2222.first_name = (user2222.first_name === '2222' || !user2222.first_name) ? 'Rohan' : user2222.first_name;
          user2222.last_name = user2222.last_name === '' ? 'Sharma' : user2222.last_name;
        }
        const userFacc111 = current.find((u: any) => (u.verified_email || '').toLowerCase() === 'facc111@kiit.ac.in');
        if (userFacc111) {
          userFacc111.must_change_password = false;
          userFacc111.onboarding_completed = true;
          userFacc111.status = 'active';
        } else {
          current.push({
            faculty_id: "facc111@kiit.ac.in",
            verified_email: "facc111@kiit.ac.in",
            user_type: "faculty",
            first_name: "facc111",
            last_name: "",
            full_name: "facc111",
            department: "Computer Science",
            designation: "Faculty Member",
            status: "active",
            computedStatus: "active",
            faculty_verifications: [{ status: "verified", review_reason: "Approved by Academic Admin" }],
            onboarding_completed: true,
            account_origin: "self",
            must_change_password: false
          });
        }
      }
    }
  }

  getOffboarding(tenantOrInstId: string): any {
    this.ensureInit();
    if (!tenantOrInstId) return null;
    const norm = tenantOrInstId.toLowerCase().trim();
    if (this.offboarding.has(norm)) return this.offboarding.get(norm);
    
    const univ = this.universities.find(
      u => u.id?.toLowerCase() === norm || 
           u.code?.toLowerCase() === norm || 
           u.domains?.some(d => d.domain.toLowerCase() === norm)
    );
    if (univ && this.offboarding.has(univ.id.toLowerCase())) {
      return this.offboarding.get(univ.id.toLowerCase());
    }

    const tenant = this.tenants.find(
      t => t.id?.toLowerCase() === norm || 
           t.slug?.toLowerCase() === norm || 
           t.institution_id?.toLowerCase() === norm
    );
    if (tenant && this.offboarding.has(tenant.id.toLowerCase())) {
      return this.offboarding.get(tenant.id.toLowerCase());
    }

    return null;
  }

  setOffboarding(tenantOrInstId: string, record: any): void {
    this.ensureInit();
    if (!tenantOrInstId) return;
    const norm = tenantOrInstId.toLowerCase().trim();
    this.offboarding.set(norm, record);

    const univ = this.universities.find(
      u => u.id?.toLowerCase() === norm || 
           u.code?.toLowerCase() === norm || 
           u.domains?.some(d => d.domain.toLowerCase() === norm)
    );
    if (univ) {
      this.offboarding.set(univ.id.toLowerCase(), record);
      if (univ.code) this.offboarding.set(univ.code.toLowerCase(), record);
      if (record.stage) {
        univ.status = record.stage === 'ACTIVE' ? 'active' : record.stage.toLowerCase();
      }
    }

    const tenant = this.tenants.find(
      t => t.id?.toLowerCase() === norm || 
           t.slug?.toLowerCase() === norm || 
           t.institution_id?.toLowerCase() === norm
    );
    if (tenant) {
      this.offboarding.set(tenant.id.toLowerCase(), record);
      this.offboarding.set(tenant.slug.toLowerCase(), record);
      if (record.stage) {
        tenant.status = record.stage === 'ACTIVE' ? 'ACTIVE' : (record.stage === 'SUSPENDED' ? 'SUSPENDED' : 'ARCHIVED');
      }
    }
  }

  getUniversities(): LocalUniversity[] {
    this.ensureInit();
    return [...this.universities];
  }

  setUniversityEntitlements(idOrCode: string, entitlements: Record<string, any>): void {
    this.ensureInit();
    const norm = (idOrCode || '').toLowerCase().trim();
    const existing = this.entitlementsStore.get(norm) || {};
    const updated = { ...existing, ...entitlements };
    this.entitlementsStore.set(norm, updated);

    const univ = this.universities.find(
      u => u.id?.toLowerCase() === norm || 
           u.code?.toLowerCase() === norm || 
           u.domains?.some(d => d.domain.toLowerCase() === norm)
    );

    if (univ) {
      univ.entitlements = { ...(univ.entitlements || {}), ...entitlements };
      if (univ.id) this.entitlementsStore.set(univ.id.toLowerCase(), univ.entitlements);
      if (univ.code) this.entitlementsStore.set(univ.code.toLowerCase(), univ.entitlements);
      for (const d of univ.domains || []) {
        if (d.domain) this.entitlementsStore.set(d.domain.toLowerCase(), univ.entitlements);
      }
    }

    const tenant = this.tenants.find(
      t => t.institution_id?.toLowerCase() === norm || 
           t.slug?.toLowerCase() === norm
    );
    if (tenant) {
      tenant.entitlements = { ...(tenant.entitlements || {}), ...entitlements };
      if (tenant.id) this.entitlementsStore.set(tenant.id.toLowerCase(), tenant.entitlements);
      if (tenant.slug) this.entitlementsStore.set(tenant.slug.toLowerCase(), tenant.entitlements);
    }
  }

  getUniversityEntitlements(idOrCode: string): Record<string, any> | null {
    this.ensureInit();
    const norm = (idOrCode || '').toLowerCase().trim();
    if (this.entitlementsStore.has(norm)) {
      return this.entitlementsStore.get(norm)!;
    }
    const univ = this.universities.find(
      u => u.id?.toLowerCase() === norm || 
           u.code?.toLowerCase() === norm || 
           u.domains?.some(d => d.domain.toLowerCase() === norm)
    );
    if (univ?.entitlements) {
      this.entitlementsStore.set(norm, univ.entitlements);
      return univ.entitlements;
    }
    return null;
  }

  addUniversity(u: Omit<LocalUniversity, "id" | "created_at">): LocalUniversity {
    this.ensureInit();
    const id = "univ-" + Math.random().toString(36).substring(2, 10);
    const created: LocalUniversity = {
      ...u,
      id,
      created_at: new Date().toISOString()
    };
    this.universities.push(created);

    const tenantId = "tenant-" + Math.random().toString(36).substring(2, 10);
    const slug = (u.code || u.short_name || u.name).toLowerCase().replace(/[^a-z0-9]/g, "");
    const tenant: LocalTenant = {
      id: tenantId,
      slug,
      institution_id: id,
      status: "ACTIVE",
      global_access_enabled: true,
      academic_projects_enabled: true,
      deployment_mode: "SHARED_DB",
      entitlements: u.entitlements || { ...DEFAULT_KIIT_ENTITLEMENTS },
      created_at: new Date().toISOString()
    };
    this.tenants.push(tenant);

    this.hostnames.push({
      id: "host-" + Math.random().toString(36).substring(2, 10),
      tenant_id: tenantId,
      hostname: `${slug}.skilllinkr.com`,
      type: "DEFAULT",
      is_primary: true,
      status: "ACTIVE",
      created_at: new Date().toISOString()
    });

    this.addAuditLog("UNIVERSITY_PROVISIONED", { universityName: u.name, slug, id });
    return created;
  }

  getTenants(): LocalTenant[] {
    this.ensureInit();
    return [...this.tenants];
  }

  getHostnames(): LocalHostname[] {
    this.ensureInit();
    return [...this.hostnames];
  }

  getAdmins(): LocalAdminAssignment[] {
    this.ensureInit();
    return [...this.admins];
  }

  addAdmin(adm: Omit<LocalAdminAssignment, "id" | "created_at">): LocalAdminAssignment {
    this.ensureInit();
    const id = "assign-" + Math.random().toString(36).substring(2, 10);
    const record: LocalAdminAssignment = {
      ...adm,
      id,
      created_at: new Date().toISOString()
    };
    this.admins.push(record);
    this.addAuditLog("ADMIN_ASSIGNED", { email: adm.email, institutionId: adm.institution_id });
    return record;
  }

  getCycles(institutionId?: string): any[] {
    this.ensureInit();
    if (!institutionId) return [...this.cycles];
    const norm = institutionId.toLowerCase().trim();
    return this.cycles.filter(c => 
      !c.institution_id || 
      c.institution_id.toLowerCase() === norm || 
      norm.includes("kiit")
    );
  }

  getUsers(institutionId?: string): any[] {
    this.ensureInit();
    const norm = (institutionId || "univ-kiit-001").toLowerCase().trim();
    if (!this.users) {
      this.users = new Map([
        ["univ-kiit-001", [...DEFAULT_KIIT_USERS]],
        ["kiit", [...DEFAULT_KIIT_USERS]],
        ["kiit.ac.in", [...DEFAULT_KIIT_USERS]]
      ]);
    }
    const list = this.users.get(norm) || this.users.get("univ-kiit-001") || DEFAULT_KIIT_USERS;
    return [...list];
  }

  addUser(institutionId: string, user: any): void {
    this.ensureInit();
    const norm = (institutionId || "univ-kiit-001").toLowerCase().trim();
    const current = this.getUsers(norm);
    const cleanEmail = (user.verified_email || user.email || "").toLowerCase().trim();
    const existingIndex = current.findIndex(u => (u.verified_email || u.email || "").toLowerCase().trim() === cleanEmail);
    if (existingIndex >= 0) {
      current[existingIndex] = { ...current[existingIndex], ...user };
    } else {
      current.unshift(user);
    }
    this.users.set(norm, current);
    this.users.set("univ-kiit-001", current);
  }

  updateUser(institutionId: string, email: string, patch: any): void {
    this.ensureInit();
    const norm = (institutionId || "univ-kiit-001").toLowerCase().trim();
    const current = this.getUsers(norm);
    const cleanEmail = (email || "").toLowerCase().trim();
    const idx = current.findIndex(u => (u.verified_email || u.email || "").toLowerCase().trim() === cleanEmail);
    if (idx >= 0) {
      const existingOrigin = current[idx].account_origin;
      const finalOrigin = (patch.account_origin === 'admin') ? 'admin' : (existingOrigin || patch.account_origin || 'self');
      current[idx] = { ...current[idx], ...patch, account_origin: finalOrigin };
      this.users.set(norm, current);
      this.users.set("univ-kiit-001", current);
    } else {
      this.addUser(norm, {
        faculty_id: cleanEmail,
        verified_email: cleanEmail,
        user_type: patch.user_type || 'student',
        first_name: patch.first_name || cleanEmail.split('@')[0],
        last_name: patch.last_name || '',
        full_name: patch.full_name || patch.first_name || cleanEmail.split('@')[0],
        department: patch.department || 'Computer Science',
        designation: patch.designation || (patch.user_type === 'faculty' ? 'Faculty Member' : 'Student'),
        status: patch.status || 'active',
        computedStatus: patch.computedStatus || (patch.onboarding_completed ? 'active' : 'pending'),
        faculty_verifications: patch.faculty_verifications || [],
        onboarding_completed: patch.onboarding_completed ?? false,
        account_origin: patch.account_origin || 'self',
        must_change_password: patch.must_change_password ?? false
      });
    }
  }

  getCycleById(id: string): any | null {
    this.ensureInit();
    if (!id) return null;
    const cleanId = String(id).trim().toLowerCase();
    return this.cycles.find(c => {
      if (!c) return false;
      if (c.id && c.id.toLowerCase() === cleanId) return true;
      if (c.name && c.name.toLowerCase() === cleanId) return true;
      return false;
    }) || null;
  }

  addCycle(cycle: any): any {
    this.ensureInit();
    const id = cycle.id || (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "cycle-" + Math.random().toString(36).substring(2, 10));
    const newCycle = {
      ...cycle,
      id,
      status: cycle.status || 'active',
      created_at: new Date().toISOString(),
      isReadOnly: false
    };
    this.cycles.unshift(newCycle);
    SharedDevStore.setAmsCollection("cycles", this.cycles);
    return newCycle;
  }

  updateCycle(id: string, updates: any): any | null {
    this.ensureInit();
    const idx = this.cycles.findIndex(c => c.id === id);
    if (idx === -1) return null;
    this.cycles[idx] = { ...this.cycles[idx], ...updates, updated_at: new Date().toISOString() };
    SharedDevStore.setAmsCollection("cycles", this.cycles);
    return this.cycles[idx];
  }

  getRosterRequests(institutionId?: string): any[] {
    this.ensureInit();
    if (!institutionId) return [...this.rosterRequests];
    const norm = institutionId.toLowerCase().trim();
    return this.rosterRequests.filter(r => 
      !r.institution_id || 
      r.institution_id.toLowerCase() === norm || 
      norm.includes("kiit")
    );
  }

  updateRosterRequest(id: string, status: string): any | null {
    this.ensureInit();
    const req = this.rosterRequests.find(r => r.id === id);
    if (req) req.status = status;
    return req || null;
  }

  getSchemes(institutionId?: string): any[] {
    this.ensureInit();
    if (!institutionId) return [...this.schemes];
    const norm = institutionId.toLowerCase().trim();
    return this.schemes.filter(s => 
      !s.institution_id || 
      s.institution_id.toLowerCase() === norm || 
      norm.includes("kiit")
    );
  }

  addScheme(scheme: any): any {
    this.ensureInit();
    const id = scheme.id || (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "scheme-" + Math.random().toString(36).substring(2, 10));
    const newScheme = {
      ...scheme,
      id,
      created_at: scheme.created_at || new Date().toISOString()
    };
    this.schemes.unshift(newScheme);
    SharedDevStore.setAmsCollection("schemes", this.schemes);
    return newScheme;
  }

  updateScheme(id: string, updates: any): any | null {
    this.ensureInit();
    const idx = this.schemes.findIndex(s => s.id === id);
    if (idx === -1) return null;
    this.schemes[idx] = { ...this.schemes[idx], ...updates, updated_at: new Date().toISOString() };
    SharedDevStore.setAmsCollection("schemes", this.schemes);
    return this.schemes[idx];
  }

  deleteScheme(id: string): boolean {
    this.ensureInit();
    const initialLen = this.schemes.length;
    this.schemes = this.schemes.filter(s => s.id !== id);
    if (this.schemes.length !== initialLen) {
      SharedDevStore.setAmsCollection("schemes", this.schemes);
      return true;
    }
    return false;
  }

  getSchemeById(id: string): any | null {
    this.ensureInit();
    if (!id) return null;
    const cleanId = String(id).trim().toLowerCase();
    return this.schemes.find(s => {
      if (!s) return false;
      if (s.id && s.id.toLowerCase() === cleanId) return true;
      if (s.name && s.name.toLowerCase() === cleanId) return true;
      return false;
    }) || null;
  }

  getStudentEligibility(cycleId?: string): any[] {
    this.ensureInit();
    if (!this.studentEligibility) this.studentEligibility = [];
    if (!cycleId) return [...this.studentEligibility];
    return this.studentEligibility.filter(r => r.cycle_id === cycleId);
  }

  addStudentEligibility(record: any): any {
    this.ensureInit();
    if (!this.studentEligibility) this.studentEligibility = [];
    const id = record.id || "elig-stu-" + Math.random().toString(36).substring(2, 10);
    const newRec = {
      ...record,
      id,
      created_at: record.created_at || new Date().toISOString()
    };
    this.studentEligibility.unshift(newRec);
    SharedDevStore.setAmsCollection("studentEligibility", this.studentEligibility);
    return newRec;
  }

  deleteStudentEligibility(id: string): boolean {
    this.ensureInit();
    if (!this.studentEligibility) this.studentEligibility = [];
    const lenBefore = this.studentEligibility.length;
    this.studentEligibility = this.studentEligibility.filter(r => r.id !== id);
    SharedDevStore.setAmsCollection("studentEligibility", this.studentEligibility);
    return this.studentEligibility.length < lenBefore;
  }

  getFacultyEligibility(cycleId?: string): any[] {
    this.ensureInit();
    this.facultyEligibility = SharedDevStore.getAmsCollection("facultyEligibility");
    if (!cycleId) return [...this.facultyEligibility];
    return this.facultyEligibility.filter(r => r.cycle_id === cycleId);
  }

  addFacultyEligibility(record: any): any {
    this.ensureInit();
    this.facultyEligibility = SharedDevStore.getAmsCollection("facultyEligibility");
    const id = record.id || "elig-fac-" + Math.random().toString(36).substring(2, 10);
    const newRec = {
      ...record,
      id,
      created_at: record.created_at || new Date().toISOString()
    };
    this.facultyEligibility.unshift(newRec);
    SharedDevStore.setAmsCollection("facultyEligibility", this.facultyEligibility);
    return newRec;
  }

  deleteFacultyEligibility(id: string): boolean {
    this.ensureInit();
    this.facultyEligibility = SharedDevStore.getAmsCollection("facultyEligibility");
    const lenBefore = this.facultyEligibility.length;
    this.facultyEligibility = this.facultyEligibility.filter(r => r.id !== id && r.faculty_id !== id);
    SharedDevStore.setAmsCollection("facultyEligibility", this.facultyEligibility);
    return this.facultyEligibility.length < lenBefore;
  }

  updateFacultyEligibility(id: string, updates: any): any | null {
    this.ensureInit();
    this.facultyEligibility = SharedDevStore.getAmsCollection("facultyEligibility");
    const idx = this.facultyEligibility.findIndex(r => r.id === id || r.faculty_id === id);
    if (idx === -1) return null;
    this.facultyEligibility[idx] = { ...this.facultyEligibility[idx], ...updates, updated_at: new Date().toISOString() };
    SharedDevStore.setAmsCollection("facultyEligibility", this.facultyEligibility);
    return this.facultyEligibility[idx];
  }

  getEditWindows(institutionId?: string): any[] {
    this.ensureInit();
    if (!this.editWindows) this.editWindows = [];
    return [...this.editWindows];
  }

  addEditWindow(window: any): any {
    this.ensureInit();
    if (!this.editWindows) this.editWindows = [];
    const id = window.id || "ew-" + Math.random().toString(36).substring(2, 10);
    const newWindow = {
      ...window,
      id,
      created_at: window.created_at || new Date().toISOString()
    };
    this.editWindows.unshift(newWindow);
    SharedDevStore.setAmsCollection("editWindows", this.editWindows);
    return newWindow;
  }

  revokeEditWindows(scope: string, targetId?: string): void {
    this.ensureInit();
    if (!this.editWindows) this.editWindows = [];
    const now = new Date().toISOString();
    this.editWindows = this.editWindows.map(w => {
      if (scope === "all_faculty") {
        return { ...w, revoked_at: now };
      }
      if (scope === "single_faculty" && (w.faculty_id === targetId || w.members?.includes(targetId))) {
        return { ...w, revoked_at: now };
      }
      return w;
    });
    SharedDevStore.setAmsCollection("editWindows", this.editWindows);
  }

  getAllocations(institutionId?: string, cycleId?: string): any[] {
    this.ensureInit();
    const persisted = SharedDevStore.getAmsCollection("academic_project_allocations");
    if (persisted && persisted.length > 0) {
      const byId = new Map(this.allocations.map((a: any) => [a.id, a]));
      for (const p of persisted) {
        byId.set(p.id, { ...(byId.get(p.id) || {}), ...p });
      }
      this.allocations = Array.from(byId.values());
    }
    let result = [...this.allocations];
    if (institutionId) {
      const norm = institutionId.toLowerCase().trim();
      result = result.filter(a => !a.institution_id || a.institution_id.toLowerCase() === norm || norm.includes("kiit") || a.institution_id === "11111111-1111-1111-1111-111111111111");
    }
    if (cycleId && cycleId !== "ALL") {
      const cleanCycle = cycleId.toLowerCase().trim();
      const filtered = result.filter(a => {
        if (!a.cycle_id) return false;
        const cId = a.cycle_id.toLowerCase().trim();
        const cName = (a.academic_cycles?.name || "").toLowerCase().trim();
        if (cId === cleanCycle || cName === cleanCycle) return true;
        if ((cleanCycle.includes("mini") || cleanCycle.includes("243r5hsr")) && (cName === "mini project" || a.project_id_code?.toLowerCase().includes("-mn"))) {
          return true;
        }
        return false;
      });
      return filtered;
    }
    return result;
  }

  addAllocation(allocation: any): any {
    this.ensureInit();
    const id = allocation.id || (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "alloc-" + Math.random().toString(36).substring(2, 10));
    const newAlloc = { ...allocation, id };
    const existingIdx = this.allocations.findIndex(a => a.id === id || (allocation.main_team_id && a.main_team_id === allocation.main_team_id));
    if (existingIdx >= 0) {
      this.allocations[existingIdx] = { ...this.allocations[existingIdx], ...newAlloc };
    } else {
      this.allocations.push(newAlloc);
    }
    SharedDevStore.setAmsCollection("academic_project_allocations", this.allocations);
    return newAlloc;
  }

  getAdminMetrics(institutionId?: string): { eligibleStudents: number; allocatedProjects: number; activeCycles: number } {
    this.ensureInit();
    const cycles = this.getCycles(institutionId);
    const activeCycles = cycles.filter(c => c.status === 'active').length;
    const allocations = this.getAllocations(institutionId);
    return {
      eligibleStudents: this.getStudentEligibility().filter((student: any) => cycles.some((cycle: any) => cycle.id === student.cycle_id)).length,
      allocatedProjects: allocations.length,
      activeCycles
    };
  }

  getSuperMetrics(): {
    totalInstitutions: number;
    activeTenants: number;
    suspendedTenants: number;
    totalTenants: number;
    globalAccessEnabled: number;
    academicProjectsEnabled: number;
    totalHostnames: number;
    totalDomains: number;
  } {
    this.ensureInit();
    const insts = this.getUniversities();
    const tenants = this.getTenants();
    return {
      totalInstitutions: insts.length,
      activeTenants: tenants.filter(t => t.status === 'ACTIVE').length,
      suspendedTenants: tenants.filter(t => t.status === 'SUSPENDED').length,
      totalTenants: tenants.length,
      globalAccessEnabled: tenants.filter(t => t.global_access_enabled).length,
      academicProjectsEnabled: tenants.filter(t => t.academic_projects_enabled).length,
      totalHostnames: this.getHostnames().length,
      totalDomains: insts.reduce((sum, u) => sum + (u.domains?.length || 0), 0)
    };
  }

  getAuditLogs(): any[] {
    this.ensureInit();
    return [...this.auditLogs];
  }

  addAuditLog(action: string, details: any): void {
    this.ensureInit();
    this.auditLogs.unshift({
      id: "audit-" + Math.random().toString(36).substring(2, 10),
      action,
      details,
      created_at: new Date().toISOString()
    });
    if (this.auditLogs.length > 50) {
      this.auditLogs.pop();
    }
  }
}

// Global singleton across hot-reloads
const globalForStore = globalThis as unknown as { localDevStore?: LocalDevStore };
if (globalForStore.localDevStore) {
  Object.setPrototypeOf(globalForStore.localDevStore, LocalDevStore.prototype);
  globalForStore.localDevStore.ensureInit();
} else {
  globalForStore.localDevStore = new LocalDevStore();
}
export const localDevStore = globalForStore.localDevStore;
if (process.env.NODE_ENV !== "production") globalForStore.localDevStore = localDevStore;
