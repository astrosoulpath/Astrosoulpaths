BEGIN;
-- NEW, UNAPPLIED candidate schema. Isolated PostgreSQL rehearsal only.
-- Existing historical migrations are not rewritten. Production use requires separate approval.
CREATE SCHEMA asp_compliance;
CREATE TABLE asp_compliance.deletion_request (
 id text PRIMARY KEY, user_id text NOT NULL UNIQUE, state text NOT NULL DEFAULT 'REQUESTED',
 was_active boolean NOT NULL, was_blocked boolean NOT NULL,
 due_at timestamptz NOT NULL, policy_version text, stage integer NOT NULL DEFAULT 0,
 attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease text, lease_until timestamptz, last_error text, completed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(state IN ('REQUESTED','RUNNING','HOLD','RETRY','COMPLETED','CANCELLED')),
 CHECK(stage BETWEEN 0 AND 5)
);
CREATE TABLE asp_compliance.deletion_event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, request_id text NOT NULL REFERENCES asp_compliance.deletion_request(id),
 event text NOT NULL, stage integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE asp_compliance.deletion_resource (
 request_id text NOT NULL REFERENCES asp_compliance.deletion_request(id), kind text NOT NULL,
 ref_hash text NOT NULL, ref_cipher text NOT NULL, PRIMARY KEY(request_id,kind,ref_hash)
);
CREATE TABLE asp_compliance.play_purchase (
 token_hash text PRIMARY KEY, order_id text NOT NULL UNIQUE, user_id text NOT NULL,
 product_id text NOT NULL, plan_name text NOT NULL, purchased_at timestamptz NOT NULL,
 days integer NOT NULL CHECK(days IN (30,365)), currency text NOT NULL, amount numeric(12,3) NOT NULL,
 gross_currency text NOT NULL,gross_amount numeric(20,9) NOT NULL,tax_amount numeric(20,9) NOT NULL,
 revoked boolean NOT NULL DEFAULT false, finalized boolean NOT NULL DEFAULT false, renewal_cancelled boolean NOT NULL DEFAULT false,
 subscription_id text NOT NULL UNIQUE, start_at timestamptz NOT NULL, end_at timestamptz NOT NULL,
 token_cipher text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON asp_compliance.play_purchase(user_id, plan_name, purchased_at);
CREATE TABLE asp_compliance.play_account_binding(binding text PRIMARY KEY,user_id text NOT NULL UNIQUE);
CREATE TABLE asp_compliance.outbox (
 event_key text PRIMARY KEY, user_id text NOT NULL, kind text NOT NULL, payload jsonb NOT NULL,
 dispatched_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
