-- Admission is distinct from book collaboration. Existing accounts remain untouched.
CREATE TABLE beta_admission_policy (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    registration_open BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT INTO beta_admission_policy (id) VALUES (1);

-- Fixed numbered seats make the ten-participant ceiling a database invariant.
-- Deleting an account anonymizes its seat rather than silently admitting an eleventh author.
CREATE TABLE beta_participants (
    slot SMALLINT PRIMARY KEY CHECK (slot BETWEEN 1 AND 10),
    user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    admitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE beta_admission_grants (
    email VARCHAR(255) PRIMARY KEY,
    token_hash VARCHAR(64) UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    consumed_at TIMESTAMPTZ,
    participant_slot SMALLINT UNIQUE REFERENCES beta_participants(slot),
    CONSTRAINT ck_beta_grant_email CHECK (
        email = lower(btrim(email)) AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        AND email !~ '[^\x20-\x7e]'
    ),
    CONSTRAINT ck_beta_grant_hash CHECK (token_hash IS NULL OR token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_beta_grant_consumption CHECK ((consumed_at IS NULL) = (participant_slot IS NULL))
);
