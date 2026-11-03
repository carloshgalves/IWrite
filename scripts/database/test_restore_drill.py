"""Safety contract tests; the real PostgreSQL drill separately proves SQL behavior."""
import importlib.util
import os
from pathlib import Path
import subprocess
import unittest
import io
import contextlib
import signal
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('restore_drill', Path(__file__).with_name('restore_drill.py'))
drill = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(drill)


class SafetyTests(unittest.TestCase):
    def test_docker_ignores_remote_selectors(self):
        poisoned = {key: 'remote-canary' for key in drill.DOCKER_SELECTORS}
        with patch.dict(os.environ, poisoned), patch.object(subprocess, 'run') as run:
            run.return_value = subprocess.CompletedProcess([], 0, b'{}', b'')
            drill.Docker().call('info')
        args, kwargs = run.call_args
        self.assertEqual(args[0][:2], ['docker', '--host=unix:///var/run/docker.sock'])
        for key in poisoned:
            self.assertNotIn(key, kwargs['env'])




class FakeDocker:
    """Lifecycle model only. PostgreSQL assertions are checked by the real drill."""
    def __init__(self, fail=None, isolation=True, filesystem=b'tmpfs\n'):
        self.fail = fail
        self.isolation = isolation
        self.filesystem = filesystem
        self.containers = {'developer-db': {'label': 'unrelated', 'damaged': False}}
        self.commands = []

    def call(self, *args, data=None, check=True, output=None):
        import json
        self.commands.append(args)
        stdout, code = b'', 0
        if args[0] == 'create':
            name = args[args.index('--name') + 1]
            label = args[args.index('--label') + 1].split('=', 1)[1]
            self.containers[name] = {'label': label, 'damaged': False}
            if self.fail == 'ambiguous_create':
                raise drill.DrillError('create failed after resource allocation')
        elif args[0] == 'inspect':
            resource = self.containers[args[1]]
            stdout = json.dumps([{'Config': {'Labels': {drill.LABEL: resource['label']}},
                                  'HostConfig': {'NetworkMode': 'none', 'Tmpfs': {'/var/lib/postgresql/data': 'rw'}},
                                  'Mounts': [{'Type': 'tmpfs' if self.isolation else 'volume',
                                              'Destination': '/var/lib/postgresql/data'}]}]).encode()
        elif args[0] == 'container':
            names = list(self.containers)
            for selector in args:
                if selector.startswith('label='):
                    label = selector.split('=', 2)[-1]
                    names = [name for name in names if self.containers[name]['label'] == label]
                if selector.startswith('name='):
                    exact_name = selector.removeprefix('name=^/').removesuffix('$')
                    names = [name for name in names if name == exact_name]
            stdout = '\n'.join(names).encode()
        elif args[0] == 'rm':
            del self.containers[args[-1]]
        elif args[0] == 'exec':
            if 'stat' in args:
                stdout = self.filesystem
            elif 'pg_dump' in args:
                if self.fail == 'dump':
                    raise drill.DrillError('dump failed')
                output.write(b'synthetic dump')
            elif 'pg_restore' in args:
                if self.fail == 'restore':
                    raise drill.DrillError('restore failed')
            elif 'psql' in args:
                if 'SHOW server_version_num' in args:
                    stdout = b'160011\n'
                else:
                    name = args[2]
                    if data == drill.ASSERTIONS.encode() and self.containers[name]['damaged']:
                        code = 1
                    if data and (b'DELETE FROM' in data or b'ALTER TABLE' in data):
                        self.containers[name]['damaged'] = True
        if check and code:
            raise drill.DrillError('SQL failed')
        return subprocess.CompletedProcess(args, code, stdout, b'')


class LifecycleTests(unittest.TestCase):
    def test_success_removes_only_fresh_resources_and_uses_no_persistent_storage(self):
        docker = FakeDocker()
        run = drill.Drill(docker)
        run.run()
        self.assertTrue(run.report['cleanup_verified'])
        self.assertEqual(run.report['status'], 'passed')
        self.assertEqual(list(docker.containers), ['developer-db'])
        creates = [args for args in docker.commands if args[0] == 'create']
        self.assertEqual(len(creates), 3)
        self.assertEqual(len({args[args.index('--name') + 1] for args in creates}), 3)
        for args in creates:
            self.assertIn('--rm', args)
            self.assertEqual(args[args.index('--network') + 1], 'none')
            self.assertNotIn('--volume', args)
            self.assertIn('/var/lib/postgresql/data:rw,noexec,nosuid,size=256m', args)

    def test_failure_paths_cleanup_even_when_create_succeeded_but_reply_failed(self):
        for stage in ('ambiguous_create', 'dump', 'restore'):
            with self.subTest(stage=stage):
                docker = FakeDocker(fail=stage)
                run = drill.Drill(docker)
                with self.assertRaises(drill.DrillError):
                    run.run()
                self.assertTrue(run.report['cleanup_verified'])
                self.assertEqual(run.report['status'], 'failed')
                self.assertEqual(list(docker.containers), ['developer-db'])

    def test_non_tmpfs_container_is_rejected_and_removed_before_start(self):
        docker = FakeDocker(isolation=False)
        run = drill.Drill(docker)
        with self.assertRaisesRegex(drill.DrillError, 'isolation'):
            run.run()
        self.assertTrue(run.report['cleanup_verified'])
        self.assertFalse(any(args[0] == 'start' for args in docker.commands))
        self.assertEqual(list(docker.containers), ['developer-db'])

    def test_effective_filesystem_must_be_tmpfs_even_if_configuration_claims_it(self):
        docker = FakeDocker(filesystem=b'ext2/ext3\n')
        run = drill.Drill(docker)
        with self.assertRaisesRegex(drill.DrillError, 'filesystem is not tmpfs'):
            run.run()
        self.assertTrue(run.report['cleanup_verified'])
        self.assertEqual(list(docker.containers), ['developer-db'])

    def test_name_collision_is_rejected_without_taking_ownership(self):
        docker = FakeDocker()
        run = drill.Drill(docker)
        name = f'iwrite-restore-{run.run_id}-source'
        docker.containers[name] = {'label': 'unrelated', 'damaged': False}
        with self.assertRaisesRegex(drill.DrillError, 'already exists'):
            run.run()
        self.assertEqual(run.owned_names, [])
        self.assertIn(name, docker.containers)
        self.assertFalse(any(args[0] in ('create', 'rm') for args in docker.commands))

    def test_cleanup_failure_cannot_report_success(self):
        docker = FakeDocker()
        original = docker.call
        def fail_remove(*args, **kwargs):
            if args[0] == 'rm':
                raise drill.DrillError('removal failed')
            return original(*args, **kwargs)
        docker.call = fail_remove
        run = drill.Drill(docker)
        with self.assertRaisesRegex(drill.DrillError, 'removal failed|remains'):
            run.run()
        self.assertFalse(run.report['cleanup_verified'])
        self.assertEqual(run.report['status'], 'failed')

    def test_cli_rejects_existing_resources_without_calling_docker(self):
        for option in ('--url=postgres://existing', '--container=developer-db', '--volume=dev-data'):
            with self.subTest(option=option), patch.object(drill.Docker, 'call') as call, contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as error:
                    drill.main([option])
                self.assertEqual(error.exception.code, 2)
                call.assert_not_called()


class CleanupSignalTests(unittest.TestCase):
    def test_cleanup_defers_repeated_sigint_and_sigterm_then_reports_interruption(self):
        for signals in ((signal.SIGTERM,), (signal.SIGINT,),
                        (signal.SIGTERM, signal.SIGINT, signal.SIGTERM, signal.SIGINT)):
            with self.subTest(signals=signals):
                docker = FakeDocker()
                original = docker.call
                injected = []
                def send_during_cleanup(*args, **kwargs):
                    if args[0] == 'container' and any(arg.startswith('label=') for arg in args) and not injected:
                        injected.append(True)
                        for signum in signals:
                            os.kill(os.getpid(), signum)
                    return original(*args, **kwargs)
                docker.call = send_during_cleanup
                run = drill.Drill(docker)
                previous = {sig: signal.getsignal(sig) for sig in (signal.SIGINT, signal.SIGTERM)}
                with patch.object(drill, 'Drill', return_value=run), contextlib.redirect_stdout(io.StringIO()):
                    code = drill.main([])
                self.assertEqual(code, 1)
                self.assertEqual(run.report['status'], 'failed')
                self.assertTrue(run.report['cleanup_verified'])
                self.assertEqual(list(docker.containers), ['developer-db'])
                self.assertTrue(injected)
                self.assertEqual({sig: signal.getsignal(sig) for sig in previous}, previous)


@unittest.skipUnless(os.environ.get('IWRITE_RUN_REAL_RESTORE_TESTS') == '1', 'explicit real Docker validation only')
class RealFailureTests(unittest.TestCase):
    def test_real_pg_restore_error_still_removes_all_owned_resources(self):
        class FailingRestore(drill.Docker):
            def call(self, *args, **kwargs):
                if 'pg_restore' in args:
                    # Execute the failure in the fresh real target, after dump/seed/start.
                    position = args.index('pg_restore')
                    args = (*args[:position + 1], '--synthetic-invalid-option')
                return super().call(*args, **kwargs)
        run = drill.Drill(FailingRestore())
        with self.assertRaisesRegex(drill.DrillError, 'Docker exec failed'):
            run.run()
        self.assertEqual(run.report['status'], 'failed')
        self.assertTrue(run.report['cleanup_verified'])
        self.assertEqual(len(run.owned_names), 2)
        print('EXPECTED_REAL_FAILURE ' + __import__('json').dumps(run.report, sort_keys=True))


@unittest.skipUnless(os.environ.get('IWRITE_RUN_REAL_RESTORE_TESTS') == '1', 'explicit real Docker validation only')
class RealCleanupSignalTests(unittest.TestCase):
    def test_repeated_signals_during_real_cleanup_preserve_unrelated_fresh_container(self):
        class SignalDuringCleanup(drill.Docker):
            injected = False
            def call(self, *args, **kwargs):
                if args[0] == 'container' and any(arg.startswith('label=') for arg in args) and not self.injected:
                    self.injected = True
                    for signum in (signal.SIGTERM, signal.SIGINT, signal.SIGTERM, signal.SIGINT):
                        os.kill(os.getpid(), signum)
                return super().call(*args, **kwargs)
        unrelated = drill.Drill()
        run = drill.Drill(SignalDuringCleanup())
        output = io.StringIO()
        try:
            # This control is also fresh/tmpfs and owned by this test, never a dev resource.
            control = unrelated.create('unrelated-control')
            before = unrelated.docker.call('inspect', '--format', '{{.Id}} {{.State.Status}}', control).stdout
            previous = {sig: signal.getsignal(sig) for sig in (signal.SIGINT, signal.SIGTERM)}
            with patch.object(drill, 'Drill', return_value=run), contextlib.redirect_stdout(output):
                code = drill.main([])
            self.assertEqual(code, 1)
            self.assertEqual(run.report['status'], 'failed')
            self.assertTrue(run.report['cleanup_verified'])
            self.assertEqual(run.report['interrupted_signals'], ['SIGTERM', 'SIGINT'])
            self.assertEqual(len(run.owned_names), 3)
            self.assertEqual(len(run.report['tmpfs_verified_roles']), 3)
            self.assertEqual({sig: signal.getsignal(sig) for sig in previous}, previous)
            after = unrelated.docker.call('inspect', '--format', '{{.Id}} {{.State.Status}}', control).stdout
            self.assertEqual(after, before)
            self.assertIn(b'running', after)
            print('EXPECTED_REAL_INTERRUPTION ' + output.getvalue().strip())
            print('UNRELATED_FRESH_CONTAINER_PRESERVED true')
        finally:
            # Fail-safe test finalizer; assertions above still fail if the script leaked.
            if not run.report['cleanup_verified']:
                run.cleanup()
            unrelated.cleanup()
        self.assertTrue(unrelated.report['cleanup_verified'])


if __name__ == '__main__':
    unittest.main()
