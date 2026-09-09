-- CreateTable
CREATE TABLE "project_memories" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "key" VARCHAR(255) NOT NULL,
    "value" TEXT NOT NULL,
    "sourceSessionId" VARCHAR(100),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_memories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_learning_patterns" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "patternKey" VARCHAR(255) NOT NULL,
    "insight" TEXT NOT NULL,
    "confidenceScore" DOUBLE PRECISION NOT NULL DEFAULT 0.8,
    "observedCount" INTEGER NOT NULL DEFAULT 1,
    "affectedProjectsCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "org_learning_patterns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_memories_tenantId_idx" ON "project_memories"("tenantId");

-- CreateIndex
CREATE INDEX "project_memories_projectId_idx" ON "project_memories"("projectId");

-- CreateIndex
CREATE INDEX "project_memories_tenantId_projectId_idx" ON "project_memories"("tenantId", "projectId");

-- CreateIndex
CREATE INDEX "project_memories_tenantId_projectId_category_idx" ON "project_memories"("tenantId", "projectId", "category");

-- CreateIndex
CREATE INDEX "org_learning_patterns_tenantId_idx" ON "org_learning_patterns"("tenantId");

-- CreateIndex
CREATE INDEX "org_learning_patterns_tenantId_category_idx" ON "org_learning_patterns"("tenantId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "org_learning_patterns_tenantId_patternKey_key" ON "org_learning_patterns"("tenantId", "patternKey");
