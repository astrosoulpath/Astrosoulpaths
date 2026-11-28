-- Additive only. Requires separate production migration approval. No existing rows/grants changed.
ALTER TYPE "DevicePlatform" ADD VALUE IF NOT EXISTS 'WEB';
