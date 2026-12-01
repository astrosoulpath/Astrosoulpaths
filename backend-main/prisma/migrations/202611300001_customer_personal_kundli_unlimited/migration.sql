CREATE TABLE public."CustomerPersonalKundli" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "inputKey" VARCHAR(64) NOT NULL,
  "response" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerPersonalKundli_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerPersonalKundli_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CustomerPersonalKundli_owner_check" CHECK ("response"->>'userId' = "userId"),
  CONSTRAINT "CustomerPersonalKundli_input_key_check" CHECK ("inputKey" ~ '^[a-f0-9]{64}$')
);
CREATE UNIQUE INDEX "CustomerPersonalKundli_userId_inputKey_key" ON public."CustomerPersonalKundli"("userId", "inputKey");
CREATE INDEX "CustomerPersonalKundli_userId_createdAt_idx" ON public."CustomerPersonalKundli"("userId", "createdAt");
