# Pillar — Priority-Sorted Task Backlog

> **Sorted by:** Criticality (🔴→🟡→🟢→🔵), then dependency order, then effort (smaller first).  
> **Execution model:** 6 sprints. Each sprint completes a vertical slice of value.

---

## Sprint 1 — Critical Foundation (11 tasks)

_Goal: Fix data integrity issues, plug security holes, and establish test infrastructure before anything else._

- [x] **T1** [P1] Soft-Delete Enforcement Across All Queries — `API` · L
- [x] **T2** [P1] Fix Route-Prefix Collision: `/reports` Registered Twice — `API` · S
- [x] **T3** [P1] Add Missing `tenantId` Enforcement on Financial Models — `API` · M
- [x] **T11** [P2] Implement Role-Based Access Control (RBAC) Middleware — `API` · XL
- [x] **T12** [P2] Add Request Body Size Limits — `API` · S
- [x] **T19** [P2] Add Field-Level Encryption for ERP Credentials — `API, DB` · L
- [x] **T21** [P3] Set Up Vitest for API Unit Tests — `API` · L
- [x] **T91** [P10] Database Query Optimization & N+1 Detection — `API` · L
- [x] **T99** [P10] Automated Database Backups & Point-in-Time Recovery — `Infra` · M
- [x] **T31** [P4] Executive Dashboard with KPI Cards — `Web, API` · XL
- [x] **T41** [P5] Global Search / Command Palette (Cmd+K) — `Web, API` · XL

---

## Sprint 2 — Security & API Hardening (16 tasks)

_Goal: Harden the API surface, fix schema issues, add pagination, and establish CI._

- [x] **T5** [P1] Enforce Unique Constraints on Auto-Generated Numbers — `API, DB` · M
- [x] **T6** [P1] Fix `Project.deletedAt` Position + Add Index — `DB` · S
- [x] **T7** [P1] Prisma Client Extension for Automatic `tenantId` Injection — `DB` · L
- [x] **T8** [P1] Fix `LienWaiver.amount` Float → Decimal — `DB` · S
- [x] **T9** [P1] Add Cascade Delete for Orphaned `RefreshToken` Records — `DB` · S
- [x] **T10** [P1] Add Database Index for `Notification` Sort Order — `DB` · S
- [x] **T4** [P1] Fix BudgetItem `actualCost` Drift — `API` · M
- [x] **T13** [P2] Add Input Sanitization for HTML/XSS in Text Fields — `API` · M
- [x] **T15** [P2] Add CORS Origin Validation for Multiple Environments — `API` · S
- [x] **T16** [P2] Add Pagination to All List Endpoints — `API` · L
- [x] **T18** [P2] Implement Webhook Signature Verification for ERP Callbacks — `API` · M
- [x] **T20** [P2] Add Comprehensive Error Codes to Error Plugin — `API` · M
- [/] **T25** [P3] Add GitHub Actions CI Pipeline — `Infra` · L
- [x] **T22** [P3] Set Up Vitest + React Testing Library for Web Tests — `Web` · L
- [x] **T23** [P3] Add Prisma Seed Script for Development Data — `DB` · L
- [x] **T80** [P8] Budget Alerts & Threshold Notifications — `API` · M

---

## Sprint 3 — Dashboard & Core UX (15 tasks)

_Goal: Transform the UI into a premium product. Dashboard, search, theming, and mobile-first._

- [x] **T35** [P4] Real-Time Notification Bell with Unread Count — `Web` · M
- [x] **T32** [P4] Project Health Score Algorithm — `API, Shared` · L
- [x] **T33** [P4] Budget Burndown Chart (Earned Value Analysis) — `Web, API` · L
- [/] **T38** [P4] Cash Flow Forecast Chart — `Web, API` · L
- [x] **T40** [P4] Portfolio-Level Summary for Multi-Project Tenants — `Web, API` · L
- [/] **T42** [P5] Dark Mode Toggle — `Web` · M
- [x] **T43** [P5] Responsive Mobile Navigation — `Web` · M
- [x] **T44** [P5] Skeleton Loading States for All Pages — `Web` · M
- [x] **T45** [P5] Toast Notification System for Mutations — `Web` · M
- [x] **T46** [P5] Breadcrumb Navigation System — `Web` · M
- [/] **T49** [P5] Accessibility (a11y) Audit & Fixes — `Web` · L
- [/] **T50** [P5] Multi-Language i18n Support (English/Spanish) — `Web` · XL
- [x] **T92** [P10] Redis Cache Layer for Hot Read Paths — `API` · L
- [x] **T96** [P10] Error Monitoring with Sentry Integration — `API, Web` · M
- [x] **T98** [P10] Rate Limit Per-Tenant (Not Just Per-IP) — `API` · M

---

## Sprint 4 — Feature Completion & Finance (18 tasks)

_Goal: Close out unfinished roadmap items and deepen financial capabilities._

- [x] **T71** [P8] AIA G702/G703 Payment Application Generator — `API, Web, DB` · XL
- [x] **T56** [P6] Auto-Generated Weekly Owner Reports (Real Data) — `API` · L
- [x] **T60** [P6] Scope Creep Dashboard & Alerts — `API, Web` · L
- [x] **T72** [P8] Lien Waiver Conditional Logic & Auto-Generation — `API, Web` · L
- [/] **T73** [P8] QuickBooks Online Bi-Directional Sync — `API` · XL
- [/] **T76** [P8] Insurance Certificate Auto-Renewal Workflow — `API` · M
- [x] **T79** [P8] Financial Audit Trail & Immutable Ledger — `API` · L
- [x] **T53** [P6] Subcontractor Bid Leveling Matrix — `API, Web, DB` · XL
- [/] **T55** [P6] Automated Bid Invitation Emails (Resend) — `API` · L
- [/] **T51** [P6] Visitor Check-in Kiosk (QR Code Logbook) — `API, Web, DB` · XL
- [x] **T52** [P6] Concrete Pour Ticketing — `API, Web, DB` · L
- [x] **T86** [P9] PDF Export for All Major Reports — `API` · L
- [/] **T90** [P9] Project Templates — `API, Web, DB` · L
- [/] **T83** [P9] Email Notification Digest System (Resend) — `API` · L
- [x] **T84** [P9] Enhanced Client Portal with Progress Photos & Budget — `Web, API` · L
- [/] **T75** [P8] Tax Withholding & 1099 Preparation — `API, DB` · L
- [x] **T77** [P8] Multi-Currency Support — `API, Web` · L
- [/] **T88** [P9] Bulk Import from CSV (Projects, Tasks, Budget Items) — `API, Web` · L

---

## Sprint 5 — AI, Analytics & Communication (22 tasks)

_Goal: Add AI-powered differentiation, enhanced analytics, and collaboration features._

- [/] **T61** [P7] AI Schedule Risk Prediction Engine — `API` · XL
- [/] **T65** [P7] Weather-Integrated Predictive Scheduling — `API` · L
- [/] **T66** [P7] Auto-Generated Daily Report Drafts — `API, Web` · L
- [/] **T62** [P7] Natural Language Project Query Interface (Multi-AI) — `API, Web` · XL
- [/] **T63** [P7] AI Contract Clause Risk Scanner (Multi-AI) — `API` · L
- [/] **T64** [P7] Predictive Material Pricing Alerts — `API` · L
- [x] **T68** [P7] RFI Auto-Routing Based on Spec Section — `API` · M
- [/] **T69** [P7] Safety Incident Pattern Detection — `API` · L
- [/] **T81** [P9] In-App Real-Time Chat (Project Channels) — `API, Web, DB` · XL
- [x] **T82** [P9] @Mention Support in Comments & Reports — `Web, API` · M
- [x] **T85** [P9] Enhanced Subcontractor Portal with Task Tracking — `Web, API` · L
- [/] **T57** [P6] Two-Way SMS Dispatch for Subcontractors (Twilio) — `API` · L
- [/] **T58** [P6] Digital O&M Manual Handover — `API, Web, DB` · XL
- [x] **T34** [P4] Subcontractor Performance Leaderboard — `Web, API` · M
- [x] **T36** [P4] Project Map View with Geolocation Pins — `Web` · L
- [ ] **T37** [P4] Weather Widget Integration on Daily Report Page — `Web, API` · M
- [x] **T39** [P4] Task Completion Velocity Chart — `Web, API` · M
- [ ] **T87** [P9] CSV/Excel Bulk Export for Analytics Data — `API` · M
- [ ] **T89** [P9] Activity Feed with Filtering & Entity Links — `Web` · M
- [ ] **T47** [P5] Drag-and-Drop Task Reordering on Kanban Board — `Web` · L
- [ ] **T74** [P8] Invoice OCR & Auto-Matching — `API` · L
- [ ] **T78** [P8] Certified Payroll Report Generation (Davis-Bacon) — `API, Web, DB` · XL

---

## Sprint 6 — Scale, Polish & Innovation (18 tasks)

_Goal: Performance at scale, DevOps maturity, and stretch innovation goals._

- [/] **T93** [P10] Database Connection Pooling with PgBouncer — `Infra` · M
- [x] **T94** [P10] Frontend Bundle Size Optimization — `Web` · L
- [ ] **T95** [P10] Structured Logging with Pino + Log Aggregation — `API, Infra` · M
- [ ] **T97** [P10] Database Migration Strategy & Zero-Downtime Deploys — `Infra` · L
- [ ] **T100** [P10] Observability Stack: Prometheus + Grafana — `Infra` · L
- [ ] **T14** [P2] Implement API Versioning Header Support — `API` · M
- [ ] **T17** [P2] Add API Request Logging with Correlation IDs — `API` · M
- [ ] **T24** [P3] Add ESLint Rules for Security Patterns — `Infra` · M
- [ ] **T26** [P3] Add Prisma Schema Validation to CI — `Infra` · S
- [ ] **T27** [P3] Add TypeScript Strict Mode — `Infra` · M
- [ ] **T28** [P3] Add Conventional Commit Linting — `Infra` · S
- [ ] **T29** [P3] Add OpenAPI/Swagger Documentation Generation — `API` · L
- [ ] **T30** [P3] Add Health Check Endpoint with Dependency Checks — `API` · S
- [ ] **T48** [P5] Keyboard Shortcuts for Power Users — `Web` · M
- [ ] **T54** [P6] PDF Plan Takeoff Integrations (Quantity Extraction) — `API` · XL
- [ ] **T59** [P6] IoT Equipment GPS Integration (Samsara Adapter) — `API` · XL
- [ ] **T67** [P7] Photo Auto-Categorization with AI Vision (Multi-AI) — `API` · L
- [ ] **T70** [P7] Automatic Progress Tracking from Photos (Multi-AI) — `API` · XL

---

## Legend

| Symbol     | Meaning                                                                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[ ]`      | Not started                                                                                                                                                      |
| `[/]`      | In progress                                                                                                                                                      |
| `[x]`      | Completed                                                                                                                                                        |
| **T#**     | Task number (matches [implementation_plan.md](file:///C:/Users/divya/.gemini/antigravity-ide/brain/ebb28b0f-c6bf-420d-b947-a1325e132bf9/implementation_plan.md)) |
| **[P#]**   | Original phase number                                                                                                                                            |
| `S/M/L/XL` | Effort estimate                                                                                                                                                  |

---

## Sprint Summary

| Sprint       | Tasks    | Estimated Effort | Focus                                                          |
| ------------ | -------- | ---------------- | -------------------------------------------------------------- |
| **Sprint 1** | 11 tasks | ~2 weeks         | Critical bugs, RBAC, encryption, test infra, dashboard, search |
| **Sprint 2** | 16 tasks | ~2 weeks         | Schema fixes, pagination, CI, sanitization, seed data          |
| **Sprint 3** | 15 tasks | ~2 weeks         | UX overhaul, analytics charts, dark mode, i18n, caching        |
| **Sprint 4** | 18 tasks | ~3 weeks         | AIA billing, QBO sync, bid leveling, owner reports, templates  |
| **Sprint 5** | 22 tasks | ~3 weeks         | AI engine, NL queries, chat, SMS, O&M handover, Kanban         |
| **Sprint 6** | 18 tasks | ~2 weeks         | PgBouncer, Prometheus, bundle opt, API docs, stretch AI goals  |

> **Total estimated timeline:** ~14 weeks (3.5 months) for a solo senior engineer working full-time.  
> With a 2–3 person team, this compresses to ~6–8 weeks.
