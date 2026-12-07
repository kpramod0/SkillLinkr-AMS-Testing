# SkillLinkr Academic Management System (AMS)
## Comprehensive Academic Administrator User Manual

**Version:** Phase E7.1 Production Standard  
**Target Roles:** Super Academic Admin & Branch Academic Admin  
**Last Updated:** October 2026  
**Audience:** University Examination Authorities, Academic Deans, Department Heads, and Branch Administrators

---

## Table of Contents
1. [Introduction & Architectural Overview](#1-introduction--architectural-overview)
2. [Role Tiers & Administrative Authority](#2-role-tiers--administrative-authority)
3. [Quick-Start Administrative Checklist](#3-quick-start-administrative-checklist)
4. [Step-by-Step Module Guide](#4-step-by-step-module-guide)
   - [Module 1: Academic Users & Directory Management](#module-1-academic-users--directory-management)
   - [Module 2: Faculty Expertise & Specialization Tagging](#module-2-faculty-expertise--specialization-tagging)
   - [Module 3: Academic Cycles & Cohort Scheduling](#module-3-academic-cycles--cohort-scheduling)
   - [Module 4: Students & Faculty Eligibility](#module-4-students--faculty-eligibility)
   - [Module 5: Faculty Supervision Capacity & Ceilings](#module-5-faculty-supervision-capacity--ceilings)
   - [Module 6: Evaluation Schemes & Weighting Rubrics](#module-6-evaluation-schemes--weighting-rubrics)
   - [Module 7: Projects & Supervisor Allocations](#module-7-projects--supervisor-allocations)
   - [Module 8: Roster Change Requests & Workflow](#module-8-roster-change-requests--workflow)
   - [Module 9: Evaluator Management & Panel Scheduling](#module-9-evaluator-management--panel-scheduling)
   - [Module 10: Official Results, Moderation & Publication](#module-10-official-results-moderation--publication)
   - [Module 11: Outcome-Based Education (OBE) & NBA Attainment](#module-11-outcome-based-education-obe--nba-attainment)
   - [Module 12: Operations & Governance](#module-12-operations--governance)
   - [Module 13: Compliance, Data Retention & Audit Trail](#module-13-compliance-data-retention--audit-trail)
5. [Separation of Duties (SoD) & Four-Eyes Rules](#5-separation-of-duties-sod--four-eyes-rules)
6. [Cross-Branch Shared Faculty Supervision Guide](#6-cross-branch-shared-faculty-supervision-guide)
7. [Troubleshooting, Security & Frequently Asked Questions (FAQ)](#7-troubleshooting-security--frequently-asked-questions-faq)

---

## 1. Introduction & Architectural Overview

SkillLinkr AMS is an enterprise-grade academic lifecycle and capstone project governance platform designed specifically for major universities and higher education institutions.

The platform provides complete end-to-end administration for:
- Student capstone project formation, team rosters, and supervisor matching.
- Multi-component examination governance (Continuous Supervision, Internal Examiners, External Examiners, Defense Panels).
- Separation of Duties (Four-Eyes publication gating, Evaluator self-finalization guards).
- Outcome-Based Education (OBE) direct assessment and NBA/NAAC accreditation compliance.
- Statutory permanent data archiving with engine-level zero hard deletions.

---

## 2. Role Tiers & Administrative Authority

SkillLinkr AMS enforces a clear hierarchical authority model:

| Role | Scope | Key Capabilities & Limits |
| :--- | :--- | :--- |
| **Super Academic Admin** | **University-Wide** | • Full authority across all departments and programs.<br>• Appoints and manages Branch Academic Administrators.<br>• Configures institutional governance policies (Four-Eyes, timezone).<br>• Accesses aggregate analytics and institution-wide export reports.<br>• Root-protected against accidental suspension or deletion. |
| **Branch Academic Admin** | **Program-Scoped**<br>*(e.g., B.Tech CSE)* | • Autonomous control over own branch's academic cycles, projects, and rosters.<br>• Sets branch faculty supervision capacities.<br>• Organizes defense panels and evaluator schedules.<br>• Strictly restricted from creating/suspending other administrators.<br>• Cannot access projects, rosters, or marks belonging to other branches. |
| **Delegated Roles**<br>*(HOD, Coordinator, Exam Authority)* | **Department or Cycle Scope** | • Scoped operational delegation for specific workflows (e.g., HOD sign-off, exam result verification).<br>• Supports time-bound validity (e.g., valid until end of academic year). |

---

## 3. Quick-Start Administrative Checklist

When launching a new academic semester or capstone project cycle, follow this sequential execution order:

```mermaid
flowchart TD
    A[Step 1: Provision Academic Users] --> B[Step 2: Create Academic Cycle]
    B --> C[Step 3: Define Faculty Capacity & Eligibility]
    C --> D[Step 4: Configure Evaluation Scheme & Rubric]
    D --> E[Step 5: Approve Projects & Supervision Allocations]
    E --> F[Step 6: Form Defense Panels & Assign Evaluators]
    F --> G[Step 7: Conduct Defense Evaluations]
    G --> H[Step 8: Moderate & Publish Official Results]
    H --> I[Step 9: Calculate OBE Outcome Attainment]
```

---

## 4. Step-by-Step Module Guide

### Module 1: Academic Users & Directory Management
**Navigation:** *Sidebar > SETUP > Academic Users*

1. **Viewing Directory:** Browse master records of students, faculty, and internal evaluators.
2. **Adding an Individual User:**
   - Click **`+ Add User`**.
   - Input Email, Full Name, Department (e.g. `CSE`), and System Role (`STUDENT`, `FACULTY`, `EVALUATOR`).
3. **Bulk CSV Import:**
   - Click **`Bulk Import Users`**.
   - Upload standard CSV with columns: `email, name, role, department, roll_number`.
   - The system automatically validates formats and deduplicates against existing records.
4. **Directory Visibility Modes:**
   - **Own Branch Mode:** Branch Admins search and view only students and faculty affiliated with their program.
   - **All University Mode:** Permits cross-departmental directory discovery for interdisciplinary initiatives.

---

### Module 2: Faculty Expertise & Specialization Tagging
**Navigation:** *Sidebar > SETUP > Faculty Expertise*

1. **Purpose:** Tag faculty with technical domains (e.g. *Artificial Intelligence*, *Cybersecurity*, *Cloud Systems*, *VLSI Design*) to enable intelligent capstone project matching and defense panel assignment.
2. **Assigning Domains:**
   - Select a faculty member.
   - Check off corresponding research domains and maximum student intake.
   - Save changes to update the auto-matching pool.

---

### Module 3: Academic Cycles & Cohort Scheduling
**Navigation:** *Sidebar > SETUP > Academic Cycles*

1. **Creating a Cycle:**
   - Click **`+ Create Academic Cycle`**.
   - Provide Cycle Name (e.g. `2026 B.Tech Capstone Project — Batch A`).
   - Select **Academic Module** (`CAPSTONE_PROJECT`).
   - Define **Start Date** and **End Date**.
   - **Program Scoping:**
     - For **Branch Admins**: The program is automatically locked to your assigned branch (e.g. `B.Tech CSE`).
     - For **Super Academic Admins**: Select the target academic program from the dropdown.
2. **Cycle Lifecycle States:**
   - `DRAFT`: Configuration in progress; invisible to students.
   - `ACTIVE`: Team formation, project proposal submissions, and supervision allocations open.
   - `EVALUATION`: Defense panels active; scoring underway.
   - `ARCHIVED`: Grades published; cycle frozen for historical OBE audit.

---

### Module 4: Students & Faculty Eligibility
**Navigation:** *Sidebar > SETUP > Students & Faculty*

1. **Eligibility Management:**
   - Every cycle requires student and faculty eligibility verification.
   - Admins can verify students for cycle enrollment (verifying prerequisite credit thresholds).
2. **Cross-Branch Faculty Eligibility:**
   - To allow an ECE faculty member to supervise a CSE project, grant them eligibility for the CSE cycle.
   - Their home branch remains ECE, but they become available for selection in the CSE cycle.

---

### Module 5: Faculty Supervision Capacity & Ceilings
**Navigation:** *Sidebar > SETUP > Faculty Capacity*

1. **Setting Capacity Ceilings:**
   - Select the target Academic Cycle.
   - Set the **Max Projects** or **Max Students** ceiling for each faculty supervisor (e.g., 4 teams per professor).
2. **Real-Time Load Counters:**
   - The table displays `Allocated / Max Capacity` in real time.
   - Over-allocation is prohibited by automated guards during supervisor approval.

---

### Module 6: Evaluation Schemes & Weighting Rubrics
**Navigation:** *Sidebar > SETUP > Evaluation Schemes*

1. **Configuring Scoring Components:**
   - Create a scheme defining the grade breakdown. For example:
     - **Continuous Supervisor Evaluation:** 30% (30 Marks)
     - **Mid-Semester Progress Review:** 20% (20 Marks)
     - **Final Defense Panel Evaluation:** 50% (50 Marks)
     - **Total:** 100 Marks (Passing Threshold: 40 Marks)
2. **Scoring Scopes:**
   - `GROUP`: Marks apply to the whole project team.
   - `INDIVIDUAL`: Marks awarded individually per student defense presentation.
   - `HYBRID`: Group rubric criteria combined with individual viva marks.
3. **Versioning:** Schemes are versioned (`v1`, `v2`). Once evaluations begin, active schemes cannot have maximum marks altered.

---

### Module 7: Projects & Supervisor Allocations
**Navigation:** *Sidebar > OPERATIONS & GOVERNANCE > Projects*

1. **Reviewing Capstone Proposals:**
   - Inspect student team submissions, problem statements, and nominated supervisors.
2. **Supervisor Assignment:**
   - Confirm or reassign project faculty supervisors.
   - The system checks supervisor capacity ceilings and conflict-of-interest rules before confirming.
3. **Status Progression:**
   - `PROPOSED` → `APPROVED` → `IN_PROGRESS` → `EVALUATED` → `COMPLETED`.

---

### Module 8: Roster Change Requests & Workflow
**Navigation:** *Sidebar > OPERATIONS & GOVERNANCE > Roster Requests*

1. **Managing Team Changes:**
   - When a student team requests to add a member, remove a member, or transfer team leadership:
   - A formal Roster Request is logged in this queue.
2. **Audit Approvals:**
   - Inspect request justifications and affected students.
   - Click **`Approve`** or **`Reject`** with an audit comment.
   - Approved changes create an immutable new roster version (`v2`, `v3`), preserving the historical snapshot.

---

### Module 9: Evaluator Management & Panel Scheduling
**Navigation:** *Sidebar > EVALUATION GOVERNANCE > Panels & Scheduling*

1. **Panel Composition:**
   - Defense panels require a minimum qualified quorum (typically **minimum 2 examiners**).
   - Assign Internal Examiners and External Industry/Academic Examiners.
2. **Conflict-of-Interest Guard:**
   - The system automatically blocks a student's supervisor from being appointed as their defense panel examiner.
3. **Scheduling Defense Slots:**
   - Assign venue (e.g. `Auditorium 3` or `Virtual Room Alpha`) and time slots.
   - Defenses are bound to the institution's official timezone (`Asia/Kolkata`).

---

### Module 10: Official Results, Moderation & Publication
**Navigation:** *Sidebar > EVALUATION GOVERNANCE > Moderation & Finalization*

1. **Reviewing Evaluator Submissions:**
   - Monitor real-time completion of examiner rubrics.
2. **Handling Moderation Cases:**
   - If an examiner awards scores with extreme standard deviation or marks are contested:
   - A **Moderation Case** is flagged in the Moderation Queue.
   - The Examination Authority reviews the case, logs a formal resolution reason, and applies a moderated adjustment.
3. **Step 1: Result Finalization:**
   - Click **`Finalize Results`** for a project. The provisional total is computed and locked into an official result record.
4. **Step 2: Four-Eyes Result Publication:**
   - If the **Four-Eyes Policy** is active, a *different* administrator must log in to click **`Publish Results`**.
   - Published results become official institutional grade sheets visible to students and eligible for degree transcripts.

---

### Module 11: Outcome-Based Education (OBE) & NBA Attainment
**Navigation:** *Sidebar > EVALUATION GOVERNANCE > OBE & Accreditation*

1. **Course & Program Outcomes:**
   - Map capstone rubric criteria to Course Outcomes (CO1 to CO6) and Program Outcomes (PO1 to PO12, PSO1 to PSO2).
2. **Attainment Formulas:**
   - Direct attainment calculated using university benchmark thresholds (e.g., percentage of students scoring $ge 60\%$ in rubric criteria mapped to PO3 Design/Development of Solutions).
3. **Accreditation Export:**
   - Export NBA SAR (Self Assessment Report) and NAAC Criterion 2 attainment matrices in one click.

---

### Module 12: Operations & Governance
**Navigation:** *Sidebar > OPERATIONS & GOVERNANCE > Operations & Governance*

This module is streamlined into **4 core tabs**:

1. **Operations Dashboard:**
   - High-level metric counters (Active Cycles, Projects, In-Flight Moderation cases, Finalization queue).
2. **Administrators & Roles:**
   - **Institutional & Branch Admins:** Appoint Branch Admins, filter by role, adjust module permissions (`ACADEMIC_CYCLES`, `STUDENTS_FACULTY`, `EVALUATIONS`, `RESULTS`, `PANELS`, `REPORTS`), and suspend/reactivate access.
   - **Delegated Roles:** Assign scoped delegations (HOD, Program Coordinator, Examination Authority) with optional validity expiration dates.
3. **Governance & Audit:**
   - **Policies & Separation of Duties:** Toggle the Four-Eyes publication gate, toggle the Evaluator self-finalization guard, and configure the institution operational timezone.
   - **Audit Review Trail:** Complete append-only searchable log of every administrative action, actor user ID, target entity, timestamp, and status.
4. **Readiness Diagnostics:**
   - Run automated pre-flight integrity audits verifying institutional academic boundaries, audit trails, and panel quorum compliance.

---

### Module 13: Compliance, Data Retention & Audit Trail
**Navigation:** *Sidebar > COMPLIANCE & POLICIES > Compliance & System Policies*

The central statutory repository for university audit standards:
- **Data Classification & Retention Horizons:** 8 official data domains with retention periods (50-year grade sheets, 15-year audit trail, 10-year project charters) and zero hard-deletion guarantees.
- **Security Invariants:** Comprehensive review of the 6 non-configurable platform architectural guarantees.
- **Separation of Duties Specifications:** Regulatory conflict-of-interest standards.
- **M2M API Governance:** OAuth2 client credentials protocols and scope hierarchies.
- **Phase E7.1 Branch Isolation Standards:** Departmental scoping benchmarks and verified test matrix.

---

## 5. Separation of Duties (SoD) & Four-Eyes Rules

To ensure compliance with university examination statutes and prevent fraud:

1. **The Four-Eyes Principle:**
   - **Why?** Prevents a single individual from unilaterally finalizing and immediately publishing official degree marks.
   - **How it works:**
     - Admin A finalizes the project evaluation result.
     - The status moves to `FINALIZED_AWAITING_PUBLICATION`.
     - Admin B (distinct user ID) reviews the finalization summary and clicks `Publish`.
     - The system enforces that `publisher_id != finalizer_id`.
2. **Evaluator Self-Finalization Guard:**
   - **Why?** Eliminates the conflict of interest where a professor who evaluated a project attempts to act as the institutional administrator who approves its final marks.
   - **How it works:** If an administrator's user ID is recorded as an examiner on project $X$, their authority to finalize project $X$ is blocked. Another non-evaluating administrator must finalize.

---

## 6. Cross-Branch Shared Faculty Supervision Guide

In interdisciplinary universities, engineering faculty often mentor capstone teams outside their home department. Phase E7.1 introduces **Safe Shared Faculty Supervision**:

### Example Scenario:
Dr. Sharma belongs to the **Electronics & Telecommunication (ECE)** department, but wishes to supervise an Artificial Intelligence IoT project in **Computer Science & Engineering (CSE)**.

### How to execute in AMS:
1. **CSE Branch Admin** opens *Sidebar > SETUP > Students & Faculty*.
2. Search for `Dr. Sharma` in the cross-branch faculty discovery view.
3. Grant Dr. Sharma eligibility for the **CSE Capstone Cycle**.
4. The CSE Admin assigns Dr. Sharma to the CSE Capstone team.
5. **Security Isolation Guaranteed:**
   - Dr. Sharma's home branch remains permanently tagged as `ECE`.
   - The CSE Admin **cannot** see Dr. Sharma's ECE students, ECE cycles, or ECE departmental capacity.
   - The ECE Admin **cannot** see the CSE project charter, CSE rubrics, or CSE evaluation scores.
   - Complete branch isolation is preserved with zero data leakage.

---

## 7. Troubleshooting, Security & Frequently Asked Questions (FAQ)

### Q1: I am a Branch Admin, why cannot I appoint another administrator?
> **Answer:** By architectural design, only **Super Academic Admins** hold university-wide authority to appoint or revoke administrators. Branch Admins hold autonomous operational authority over their assigned branch program only.

### Q2: Why is the "Publish" button disabled after I finalized a project?
> **Answer:** The **Four-Eyes Publication Policy** is active in your institution. The administrator who finalized the evaluation cannot publish it. Have another authorized Academic Admin or Examination Authority log in to publish the results.

### Q3: An examiner accidentally submitted incorrect marks. How do I fix it?
> **Answer:** Submitted rubric marks are locked by security invariant #2 (Zero Post-Submission Mark Tampering). To adjust marks legitimately, open *Sidebar > EVALUATION GOVERNANCE > Moderation & Finalization*, create a **Moderation Case**, specify the adjustment reason (e.g. `Transcription Error in Criteria 3`), and apply the moderated score. The original score and the moderated adjustment are both preserved in the audit log.

### Q4: Can an academic record or student result be deleted from the database?
> **Answer:** **No.** Automated hard deletions are permanently prohibited by database triggers. Any superseded record (such as an interim roster) is archived with a version increment (`v1` $\to$ `v2`), ensuring 100% data auditability for UGC, NAAC, and NBA accreditation teams.

---

*SkillLinkr Academic Management System — Standard Operating Procedure & Administrative Manual.*
