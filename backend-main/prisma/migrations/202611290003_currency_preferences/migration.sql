BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TABLE public."CurrencyPreference" (
 "userId" TEXT PRIMARY KEY REFERENCES public."User"(id) ON DELETE CASCADE,
 currency VARCHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
 "countryCode" VARCHAR(2) CHECK ("countryCode" ~ '^[A-Z]{2}$'),
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
);
COMMIT;
