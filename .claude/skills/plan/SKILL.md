# Planning Skill

Before implementing any non-trivial change (3+ steps or architectural decisions), follow this workflow.

## 1. Understand the Problem

- Read the user's request carefully. Identify what is being asked vs. what is implied.
- Clarify ambiguous requirements before proceeding.
- Determine which domain modules are affected.

## 2. Research the Architecture

- Consult the AGENTS.md Task Router to find relevant `.claude/rules/` guides.
- Search `apps/api/src/modules/` for existing patterns in the target domain.
- Search `apps/web/src/features/` for existing frontend implementations.
- Search `packages/shared/src/types/` for existing type definitions.
- Check `packages/database/prisma/schema/` for existing data models.

## 3. Identify Reusable Code

- Check `apps/web/src/components/ui/` for existing UI primitives.
- Check `apps/api/src/plugins/` for existing middleware.
- Check `apps/api/src/common/` for existing utilities.
- Never create something that already exists — extend it instead.

## 4. Design the Solution

- List every file that needs to be created or modified.
- For each file, describe the change in one sentence.
- Identify any database schema changes needed.
- Identify shared type additions needed.
- Estimate the order of implementation (dependencies first).

## 5. Check for Risks

- Does this change affect multi-tenancy isolation?
- Does this change affect authentication/authorization?
- Does this change require database migration?
- Could this break existing API contracts?
- Does this introduce new dependencies?

## 6. Present the Plan

Present the plan to the user before implementing. Include:

- Files to create/modify (with full paths)
- Schema changes (if any)
- Migration needs
- Testing approach
- Risks and mitigations

## 7. Execute

Only after the user approves the plan, begin implementation following the plan's order.
