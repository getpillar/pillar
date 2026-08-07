# PillarAI System

## Overview

PillarAI is the autonomous AI intelligence layer. It runs as a separate service (`apps/ai`, port 4100) and processes domain events from the main API to provide predictive analytics, natural language queries, and risk detection.

## Architecture

```
API Server (apps/api)
  └─ dbEventEmitter("mutation")
       └─ pillarAIPublisher.classifyAndPublish()
            └─ Redis Pub/Sub → PillarAI Service (apps/ai)
                                  └─ Mastra Agent Framework
                                       └─ LLM (Gemini/OpenAI/Anthropic)
```

## Key Components

### API Side (`apps/api`)

- `apps/api/src/modules/pillar-ai/index.js` — `pillarAIPublisher` that classifies database mutations into domain events and publishes them via Redis.
- `apps/api/src/modules/pillar-ai/pillar-ai.routes.ts` — REST endpoints for AI conversations and SSE streaming.

### AI Service (`apps/ai`)

```
apps/ai/src/
├── server.ts          # Fastify server entry point (port 4100)
├── worker.ts          # Background event processing worker
├── mastra/            # Mastra agent framework configuration
├── domain/            # Domain-specific event handlers and classifiers
├── common/            # Shared utilities
└── evals/             # LLM evaluation/testing
```

### Frontend (`apps/web`)

- `apps/web/src/features/pillar-ai/` — AI chat interface and components
- `apps/web/src/features/pillar-ai/hooks/usePillarAISSE.ts` — Server-Sent Events hook for streaming AI responses
- `apps/web/src/lib/api/pillar-ai.api.ts` — API client for AI endpoints

## Configuration

All PillarAI config is in the root `.env` and validated by `@pillar/config`:

```env
PILLAR_AI_ENABLED=false          # Master toggle
PILLAR_AI_LLM_PROVIDER=google   # google | openai | anthropic
PILLAR_AI_API_KEY=your-key
PILLAR_AI_MODEL=gemini-3.6-flash
PILLAR_AI_MAX_TOKENS=4096
PILLAR_AI_TEMPERATURE=0.1
PILLAR_AI_WORKER_CONCURRENCY=3
PILLAR_AI_PORT=4100
PILLAR_AI_MAX_CONCURRENT_PER_TENANT=5
```

## Domain Event Flow

1. A database mutation occurs (e.g., `Project.update`).
2. `dbEventEmitter` emits a `mutation` event in `app.ts`.
3. If `pillarAIConfig.enabled`, `pillarAIPublisher.classifyAndPublish()` is called.
4. The publisher classifies the mutation by model and operation, then publishes a domain event to Redis.
5. The PillarAI service consumes the event and processes it through Mastra agents.

## Database Models

PillarAI-specific models live in `packages/database/prisma/schema/pillar-ai.prisma`:

- `AIConversation` — Chat session per user per tenant
- `AIMessage` — Individual messages in a conversation

## Safety Rules

- Never modify PillarAI agent behavior without explicit approval.
- Never change LLM configuration defaults without discussing cost implications.
- Always guard PillarAI features behind `pillarAIConfig.enabled` check.
- Never expose raw LLM responses to users without sanitization.
- Respect `maxConcurrentPerTenant` to prevent abuse.
