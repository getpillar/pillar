# Product Overview

## What is Pillar?

Pillar is a scalable, multi-tenant Real Estate & Construction Management Platform. It is the single source of truth for construction firms managing multi-phase projects — replacing fragmented spreadsheets and legacy tools with a unified, AI-augmented system.

## Who Uses Pillar?

- **General Contractors (GCs)**: Manage field crews, subcontractors, budgets, and project timelines across multiple active job sites.
- **Real Estate Developers**: Track property portfolios, construction progress, budgets, and financial forecasts.
- **Construction Managers**: Coordinate inspections, RFIs, submittals, permits, change orders, and daily reports.
- **Subcontractors** (via Portal): Submit invoices, view project documents, and track assigned work.

## Business Goals

- Centralize all construction project data in one platform.
- Provide real-time visibility into project health, budget, and schedule.
- Enable field teams to report from job sites with offline-capable features.
- Automate compliance tracking, safety inspections, and regulatory workflows.
- Use AI to surface risks, forecast budgets, and accelerate decision-making.

## Core Product Modules

| Module               | Purpose                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------- |
| **Projects**         | Central hub for all project data — phases, milestones, teams, settings                        |
| **Budget & Finance** | Budget line items, expenses, cost codes, cash flow forecasts, retainage, payment applications |
| **Field Ops**        | Daily logs, site inspections, safety checklists, weather tracking, concrete pours             |
| **RFIs**             | Request for Information lifecycle — create, assign, respond, track resolution                 |
| **Submittals**       | Material/equipment submittal workflow with approval chains                                    |
| **Procurement**      | Purchase orders, vendor management, material tracking, lien waivers                           |
| **Equipment**        | Asset tracking, fuel/mileage logs, maintenance scheduling                                     |
| **Labor**            | Timecards, per diem, labor planning, crew management                                          |
| **Compliance**       | Insurance certificates, OSHA requirements, license tracking, automated compliance scanning    |
| **Documents**        | File management with versioning, revision overlays, blueprints                                |
| **Change Orders**    | Scope changes with cost impact tracking                                                       |
| **Permits**          | Permit tracking and status management                                                         |
| **Analytics**        | Project forecasting, risk radar, cost analytics, dashboards                                   |
| **CRM**              | Customer/client relationship management                                                       |
| **Properties**       | Real estate property portfolio management                                                     |
| **Notifications**    | In-app and email notification system                                                          |
| **PillarAI**         | AI-powered analytics, natural language queries, domain event processing                       |
| **Portals**          | Subcontractor/client external access portals                                                  |
| **BIM**              | Building Information Modeling integration                                                     |
| **Reports**          | Scheduled and on-demand reporting (owner reports, safety reports)                             |
| **Search**           | Global search across all entities                                                             |
| **ERP**              | Enterprise resource planning integrations (webhook-based)                                     |
| **Invitations**      | Team member invitation and onboarding flow                                                    |

## Key Terminology

| Term                    | Definition                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------- |
| **Tenant**              | Top-level organizational entity. All data is scoped to a tenant.                                     |
| **TenantMembership**    | Join table linking Users to Tenants with Role + Permissions.                                         |
| **Project**             | A construction project — the central node connecting tasks, budgets, RFIs, equipment, etc.           |
| **Cost Code**           | Budget classification system (CSI divisions) for categorizing expenses.                              |
| **RFI**                 | Request for Information — formal question requiring an official answer.                              |
| **Submittal**           | Document submitted for approval (shop drawings, material samples, etc.).                             |
| **Change Order**        | Formal modification to a project's scope, cost, or schedule.                                         |
| **Daily Log**           | Daily field report capturing weather, labor, equipment, and site conditions.                         |
| **Lien Waiver**         | Legal document waiving the right to file a lien, exchanged for payment.                              |
| **Retainage**           | Percentage of payment withheld until project completion.                                             |
| **Payment Application** | Contractor's periodic request for payment (like AIA G702/G703).                                      |
| **PillarAI**            | The autonomous AI intelligence layer that processes domain events and provides predictive analytics. |
| **Domain Event**        | A database mutation that PillarAI classifies and publishes for downstream processing.                |
| **tenantContext**       | AsyncLocalStorage context carrying `tenantId` and `userId` for database isolation.                   |
