ALTER TABLE "tasks" ADD COLUMN "nextAction" TEXT, ADD COLUMN "completionCriterion" TEXT, ADD COLUMN "nextActionUpdatedAt" TIMESTAMP(3);
ALTER TABLE "focus_sessions" ADD COLUMN "taskName" TEXT, ADD COLUMN "projectName" TEXT;
UPDATE "focus_sessions" AS s SET "taskName" = t."name", "projectName" = t."project" FROM "tasks" AS t WHERE s."taskId" = t."id";
