# BuildTrack

A scalable, multi-tenant platform for real estate and construction management.

## Who is this for?

BuildTrack is designed for **General Contractors, Real Estate Developers, and Construction Managers** who need a centralized system to oversee multi-phase projects. It provides a single source of truth for field operations, resource allocation, and project tracking, eliminating the need for fragmented spreadsheets and legacy software.

## Core Platform Features

- **Project & Site Management**: Centralized dashboards to track project phases, milestones, and real-time progress across multiple sites.
- **Field Operations**: Dedicated modules for site inspections, daily logs, and issue reporting directly from the field.
- **Resource Allocation**: Efficiently manage and monitor equipment, materials, and labor distribution.
- **Multi-Tenant Architecture**: Securely manage multiple organizations, projects, and teams with robust role-based access control (RBAC).

## Architecture & Tech Stack

BuildTrack is a monorepo managed with **Turborepo** and **pnpm**, enforcing a clean separation of concerns:

- **Frontend (`apps/web`)**: React + Vite application utilizing a feature-driven domain architecture.
- **Backend (`apps/api`)**: Fastify-based REST API structured with Domain-Driven Design (DDD).
- **Database (`packages/database`)**: Prisma ORM with centralized schemas and migrations.
- **Shared Packages (`packages/shared`)**: Shared TypeScript types and utilities to ensure end-to-end type safety.

## Key Technical Features

- **Monorepo Structure**: Optimized build pipelines and shared caching via Turborepo.
- **End-to-End Type Safety**: Shared TypeScript interfaces between the Fastify backend and React frontend.
- **Domain-Driven Organization**: Both the API and Web applications are modularized by domain for maintainability and scalability.
- **Containerization**: Full Docker support with `docker-compose` for localized development and production deployments.
- **Centralized Configuration**: Single root `.env` for managing secrets across all apps and packages.

## Development Commands

Run the following from the repository root using `pnpm`:

- `pnpm dev` - Start all development servers (API & Web).
- `pnpm build` - Build all packages and applications.
- `pnpm lint` / `pnpm format` - Run linting and formatting across the workspace.
- `pnpm db:push` / `pnpm db:migrate` - Apply Prisma schema changes to the database.
- `pnpm docker:dev` - Start the local Docker development stack.
