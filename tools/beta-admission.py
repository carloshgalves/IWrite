#!/usr/bin/env python3
"""Private operator console. Uses libpq PG* / PGPASSFILE; never an application endpoint."""
import argparse
import getpass
import hashlib
import os
import re
import secrets
import subprocess
import sys
from pathlib import Path


def literal(value):
    return "'" + value.replace("'", "''") + "'"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["open", "close", "status", "allow", "invite", "revoke", "enroll-existing"])
    parser.add_argument("--ttl-hours", type=int, default=72)
    parser.add_argument("--token-file", type=Path, help="New private file for the invitation code (required for invite)")
    args = parser.parse_args()
    if not 1 <= args.ttl_hours <= 720:
        parser.error("TTL must be between 1 and 720 hours")
    if args.action == "invite" and args.token_file is None:
        parser.error("invite requires --token-file; deliver this file privately, never as a URL")

    token = None
    token_fd = None
    if args.action == "invite":
        # Exclusive creation and restrictive permissions BEFORE changing the database.
        token_fd = os.open(args.token_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        token = secrets.token_urlsafe(32)

    try:
        if args.action in ("open", "close"):
            sql = "UPDATE beta_admission_policy SET registration_open = " + ("true" if args.action == "open" else "false") + " WHERE id = 1 RETURNING 1"
        elif args.action == "status":
            sql = "SELECT registration_open, (SELECT count(*) FROM beta_participants) AS occupied, 10 AS capacity FROM beta_admission_policy WHERE id = 1"
        else:
            email = os.environ.get("IWRITE_BETA_EMAIL") or getpass.getpass("Recipient email (hidden): ")
            # Same trim, ASCII and lowercase policy as backend EmailNormalizer.
            email = email.strip(''.join(chr(n) for n in range(33)))
            if not email.isascii() or len(email) > 255 or re.search(r"[\x00-\x20\x7f]", email) or not re.fullmatch(r"[^@]+@[^@]+\.[^@]+", email):
                raise ValueError("Invalid recipient email")
            email = literal(email.lower())
            if args.action == "revoke":
                sql = f"UPDATE beta_admission_grants SET revoked_at = clock_timestamp() WHERE email = {email} AND consumed_at IS NULL RETURNING 1"
            elif args.action == "enroll-existing":
                sql = f"""INSERT INTO beta_participants (slot, user_id)
                    SELECT s.n, u.id FROM users u CROSS JOIN LATERAL
                    (SELECT n FROM generate_series(1,10) n WHERE NOT EXISTS
                    (SELECT 1 FROM beta_participants p WHERE p.slot = n) ORDER BY n LIMIT 1) s
                    WHERE u.email = {email} AND NOT EXISTS
                    (SELECT 1 FROM beta_participants p WHERE p.user_id = u.id) RETURNING 1"""
            else:
                digest = literal(hashlib.sha256(token.encode()).hexdigest()) if token else "NULL"
                sql = f"""INSERT INTO beta_admission_grants (email, token_hash, expires_at)
                    VALUES ({email}, {digest}, clock_timestamp() + interval '{args.ttl_hours} hours')
                    ON CONFLICT (email) DO UPDATE SET token_hash = excluded.token_hash,
                    expires_at = excluded.expires_at, revoked_at = NULL
                    WHERE beta_admission_grants.consumed_at IS NULL RETURNING 1"""

        # All operators use the same lock order as registration. Disable SQL echo/statement logs
        # for this private session so contacts/hashes do not enter ordinary statement logs.
        statement = """BEGIN;
SET LOCAL standard_conforming_strings = on;
SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';
SET LOCAL log_min_duration_statement = -1;
SET LOCAL log_min_duration_sample = -1;
DO $$ BEGIN PERFORM id FROM beta_admission_policy WHERE id = 1 FOR UPDATE; END $$;
""" + sql + ";\nCOMMIT;\n"
        result = subprocess.run(["psql", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"],
                                input=statement, text=True, capture_output=True, check=False)
        if result.returncode:
            # SQL/driver diagnostics can contain private contacts; do not echo them.
            raise ValueError("Operation failed; verify the private database connection and operator privileges")
        if args.action == "status":
            print("registration_open|occupied|capacity")
            print(result.stdout.strip())
        else:
            if result.stdout.strip() != "1":
                raise ValueError("No change: check recipient, consumed grant, or remaining capacity")
            if token_fd is not None:
                os.write(token_fd, (token + "\n").encode())
            print("Operation completed.")
    except BaseException:
        if token_fd is not None:
            args.token_file.unlink(missing_ok=True)
        raise
    finally:
        if token_fd is not None:
            os.close(token_fd)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as error:
        # OSError may contain file paths, but never query text or invitation values.
        print(str(error), file=sys.stderr)
        sys.exit(1)
