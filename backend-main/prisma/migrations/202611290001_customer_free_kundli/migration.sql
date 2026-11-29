-- Additive only. No historical ownership is inferred from shared chart hashes.
CREATE TABLE public."CustomerFreeKundli" (
  "userId" TEXT PRIMARY KEY REFERENCES public."User"(id) ON DELETE CASCADE,
  response JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Runtime SELECT/INSERT grants require a separately reviewed deployment step.
-- No UPDATE/DELETE privilege is required for the generation endpoint.
