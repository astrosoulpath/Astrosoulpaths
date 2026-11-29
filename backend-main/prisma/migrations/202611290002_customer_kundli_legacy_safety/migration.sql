BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
LOCK TABLE public."User" IN SHARE ROW EXCLUSIVE MODE;
-- Additive rollout barrier. Apply only during an approved writer-excluded cutover.
CREATE TABLE public."CustomerFreeKundliCutover" (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  "cutoverAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
);
INSERT INTO public."CustomerFreeKundliCutover" (id) VALUES (TRUE);
DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."User" u
    CROSS JOIN public."CustomerFreeKundliCutover" p
    WHERE u."createdAt" >= p."cutoverAt"
  ) THEN
    RAISE EXCEPTION 'KUNDLI_CUTOVER_TIMESTAMP_REVIEW_REQUIRED';
  END IF;
END
$guard$;

CREATE TABLE public."CustomerFreeKundliEligibility" (
  "userId" TEXT PRIMARY KEY REFERENCES public."User"(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision = 'VERIFIED_UNUSED'),
  "evidenceSha256" TEXT NOT NULL CHECK ("evidenceSha256" ~ '^[a-f0-9]{64}$'),
  "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
);
-- No automatic historical backfill. Runtime needs SELECT only on both tables.

COMMIT;
