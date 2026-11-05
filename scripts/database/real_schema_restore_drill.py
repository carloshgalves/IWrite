#!/usr/bin/env python3
"""Real IWrite schema, synthetic data only; all databases and backup storage are ephemeral."""
import hashlib
import json
import os
from pathlib import Path
import select
import secrets
import signal
import socket
import subprocess
import threading
import time

from encrypted_restore_drill import EncryptedStore, protected_directory
from restore_drill import Drill, DrillError

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = Path(__file__).with_name('real_schema_fixture.sql').read_text()
# Canonical whole-row comparison covers every public table including Flyway history.
DIGEST = """
DO $$ DECLARE t record; h text; BEGIN
 CREATE TEMP TABLE recovery_digests (name text, digest text);
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
   EXECUTE format('SELECT md5(coalesce(string_agg(row_to_json(x)::text, '''' ORDER BY row_to_json(x)::text), '''')) FROM public.%I x', t.tablename) INTO h;
   INSERT INTO recovery_digests VALUES (t.tablename,h);
 END LOOP;
END $$;
SELECT name || ':' || digest FROM recovery_digests ORDER BY name;
SELECT 'constraint:' || r.relname || ':' || c.conname || ':' || c.contype::text || ':' || c.convalidated::text || ':' || c.condeferrable::text || ':' || CASE WHEN c.contype='c' THEN 'CHECK' ELSE pg_get_constraintdef(c.oid) END
FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid JOIN pg_namespace n ON n.oid=r.relnamespace
WHERE n.nspname='public' ORDER BY r.relname,c.conname;
"""
CONSTRAINTS = """
DO $$ BEGIN
 IF (SELECT count(*) FROM books WHERE id IN ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000004')) <> 2 THEN RAISE EXCEPTION 'books missing'; END IF;
 IF (SELECT count(*) FROM scenes s JOIN chapters c ON c.id=s.chapter_id AND c.book_id=s.book_id JOIN sections z ON z.id=c.section_id AND z.book_id=c.book_id JOIN books b ON b.id=s.book_id JOIN tenant_memberships m ON m.tenant_id=b.tenant_id AND m.user_id=b.owner_user_id) <> 2 THEN RAISE EXCEPTION 'relationships differ'; END IF;
 IF NOT EXISTS (SELECT 1 FROM book_word_count_events WHERE actor_user_id='10000000-0000-0000-0000-000000000002' AND event_type='CONTENT_SAVE') THEN RAISE EXCEPTION 'authorship missing'; END IF;
 IF NOT EXISTS (SELECT 1 FROM scene_versions WHERE content_text='Synthetic earlier' AND scene_id='10000000-0000-0000-0000-000000000007') THEN RAISE EXCEPTION 'version missing'; END IF;
 BEGIN
  UPDATE books SET owner_user_id='20000000-0000-0000-0000-000000000002' WHERE id='10000000-0000-0000-0000-000000000004';
  RAISE EXCEPTION 'cross workspace owner accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO tenant_memberships (id,tenant_id,user_id,role,joined_at) VALUES ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','OWNER',now());
  RAISE EXCEPTION 'duplicate membership accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  UPDATE tenant_memberships SET role='INVALID' WHERE id='10000000-0000-0000-0000-000000000003';
  RAISE EXCEPTION 'invalid role accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
"""


class Proxy:
    """Forward loopback JDBC only into the new networkless container via docker exec."""
    def __init__(self, drill, container):
        self.drill, self.container = drill, container
        self.sock = socket.socket()
        self.sock.bind(('127.0.0.1', 0))
        self.sock.listen()
        self.sock.settimeout(0.2)
        self.stop = threading.Event()
        self.workers = []

    def __enter__(self):
        self.thread = threading.Thread(target=self.accept, daemon=True)
        self.thread.start()
        return self.sock.getsockname()[1]

    def accept(self):
        while not self.stop.is_set():
            try:
                client, _ = self.sock.accept()
            except (TimeoutError, OSError):
                continue
            thread = threading.Thread(target=self.forward, args=(client,), daemon=True)
            self.workers.append(thread)
            thread.start()

    def forward(self, client):
        env = {k: v for k, v in os.environ.items() if k not in ('DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')}
        process = subprocess.Popen(['docker', '--host=unix:///var/run/docker.sock', 'exec', '-i', self.container,
                                    'nc', '127.0.0.1', '5432'],
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)
        try:
            while not self.stop.is_set():
                readable, _, _ = select.select([client, process.stdout], [], [], 0.2)
                if client in readable:
                    data = client.recv(65536)
                    if not data: break
                    process.stdin.write(data)
                    process.stdin.flush()
                if process.stdout in readable:
                    data = os.read(process.stdout.fileno(), 65536)
                    if not data: break
                    client.sendall(data)
        finally:
            client.close()
            process.terminate()
            try: process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()

    def __exit__(self, *_):
        self.stop.set()
        self.thread.join()
        self.sock.close()
        for worker in self.workers: worker.join(timeout=10)
        if any(worker.is_alive() for worker in self.workers):
            raise DrillError('JDBC proxy cleanup failed')


def flyway(drill, container, mode, marker):
    with Proxy(drill, container) as port:
        env = dict(os.environ, IWRITE_RECOVERY_PORT=str(port), IWRITE_RECOVERY_FLYWAY=mode, IWRITE_RECOVERY_MARKER=marker)
        result = subprocess.run(['./mvnw', '-s', '.mvn/local-settings.xml', '-Dtest=' + ('RecoveryAuthorizationTest' if mode == 'authorization' else 'RecoveryFlywayTest'), 'test'],
                                cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=600)
        if result.returncode:
            raise DrillError(f'Flyway {mode} failed (exit {result.returncode})')


def run():
    drill = Drill()
    started = time.monotonic()
    try:
        drill.docker.call('info', '--format', '{{.ServerVersion}}')
        with protected_directory() as directory:
            store = EncryptedStore(directory)
            identity = store.provenance()
            store.init()
            source = drill.create('source')
            marker = secrets.token_hex(32)
            drill.sql(source, "CREATE SCHEMA recovery_guard; CREATE TABLE recovery_guard.marker (token text NOT NULL); INSERT INTO recovery_guard.marker VALUES ('" + marker + "');")
            flyway(drill, source, 'migrate', marker)
            drill.sql(source, FIXTURE)
            drill.report['stage'] = 'source_constraints'
            drill.sql(source, CONSTRAINTS)
            drill.report['stage'] = 'source_digest'
            baseline = drill.sql(source, DIGEST).stdout
            dump = drill.docker.call('exec', source, 'pg_dump', '-U', 'postgres', '-d', 'drill', '--format=custom', '--no-owner', '--no-acl').stdout
            store.backup(dump)
            drill.sql(source, "DELETE FROM scenes WHERE id='10000000-0000-0000-0000-000000000007';")
            if drill.sql(source, DIGEST).stdout == baseline:
                raise DrillError('deletion negative control failed')
            restored = store.restore()
            if hashlib.sha256(restored).digest() != hashlib.sha256(dump).digest():
                raise DrillError('dump mismatch')
            target = drill.create('target')
            drill.docker.call('exec', '-i', target, 'pg_restore', '-U', 'postgres', '-d', 'drill', '--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', data=restored)
            drill.report['stage'] = 'target_flyway_validate'
            flyway(drill, target, 'validate', marker)
            drill.report['stage'] = 'target_constraints'
            drill.sql(target, CONSTRAINTS)
            drill.report['stage'] = 'target_authorization'
            flyway(drill, target, 'authorization', marker)
            drill.report['stage'] = 'target_digest'
            if drill.sql(target, DIGEST).stdout != baseline:
                raise DrillError('restored data differs')
            drill.report['stage'] = 'synthetic_migration_failure'
            flyway(drill, target, 'failure', marker)
            flyway(drill, target, 'validate', marker)
            if drill.sql(target, DIGEST).stdout != baseline:
                raise DrillError('failed migration did not roll back')
            drill.report['stage'] = 'migration_recovery_restore'
            recovered = drill.create('migration-recovery')
            drill.docker.call('exec', '-i', recovered, 'pg_restore', '-U', 'postgres', '-d', 'drill', '--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', data=store.restore())
            drill.report['stage'] = 'migration_recovery_validate'
            flyway(drill, recovered, 'validate', marker)
            drill.sql(recovered, CONSTRAINTS)
            if drill.sql(recovered, DIGEST).stdout != baseline:
                raise DrillError('migration recovery data differs')
            drill.report['stage'] = 'restic_provenance'
            if identity != store.provenance():
                raise DrillError('restic executable changed')
            drill.report.update(status='passed', restic=identity, dump_sha256=hashlib.sha256(dump).hexdigest(),
                                scenarios=['deletion_restore', 'restored_author_access', 'failed_flyway_migration_rollback', 'migration_recovery_restore'])
    except BaseException as error:
        drill.report['status'] = 'failed'
        if isinstance(error, DrillError):
            drill.report['error'] = str(error)
        raise
    finally:
        try:
            drill.cleanup()
        except BaseException:
            drill.report['stage'] = 'cleanup'
            drill.report['status'] = 'failed'
            raise
        finally:
            drill.report['elapsed_seconds'] = round(time.monotonic() - started, 3)
            drill.report['finished_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
            print(json.dumps(drill.report, sort_keys=True))


if __name__ == '__main__':
    import argparse
    argparse.ArgumentParser(description=__doc__).parse_args()
    signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
    try:
        run()
    except (Exception, KeyboardInterrupt):
        raise SystemExit(1)
