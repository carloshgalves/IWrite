-- SYNTHETIC E2E DATA ONLY. Run only in the fresh, disposable E2E database.
-- Three independent one-use invitations support Playwright retries without reusing a token.
BEGIN;
-- Fail before any mutation when this fixture is accidentally pointed at another database.
-- iwrite_e2e is the dedicated disposable PostgreSQL database in docker-compose.e2e.yml.
DO $$
BEGIN
    IF current_database() <> 'iwrite_e2e' THEN
        RAISE EXCEPTION 'Synthetic beta E2E seed requires iwrite_e2e database';
    END IF;
END
$$;
SELECT id FROM beta_admission_policy WHERE id = 1 FOR UPDATE;
INSERT INTO beta_admission_grants (email, token_hash, expires_at)
SELECT 'beta-e2e-' || n || '@iwrite.local',
       encode(sha256(convert_to(repeat(n::text, 43), 'UTF8')), 'hex'),
       clock_timestamp() + interval '1 day'
FROM generate_series(0, 2) n;
UPDATE beta_admission_policy SET registration_open = true WHERE id = 1;
COMMIT;
