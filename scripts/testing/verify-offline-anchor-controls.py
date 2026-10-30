"""Run assertion-based F1 negative controls in a disposable source copy."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile

repo = Path(__file__).resolve().parents[2]
source = repo / 'web'
evidence = repo / 'target/issue-304-f1'
evidence.mkdir(parents=True, exist_ok=True)
root = Path(tempfile.mkdtemp(prefix='iwrite-anchor-controls-'))
results = []
try:
    for name in ['src', 'public']:
        shutil.copytree(source / name, root / name)
    for name in ['vitest.config.mjs', 'package.json']:
        shutil.copy2(source / name, root / name)
    (root / 'node_modules').symlink_to(source / 'node_modules', target_is_directory=True)
    worker = root / 'public/offline-sw.js'
    vault = root / 'public/offline/vault.js'
    original_worker, original_vault = worker.read_text(), vault.read_text()
    baseline = subprocess.check_output(['git', 'show', 'bbe6ef6a22180f7458136f4e3bac3474f4cab793:web/public/offline-sw.js'], cwd=repo, text=True)
    controls = [
        ('baseline-saturation', worker, original_worker, baseline, '140 authorized replacements'),
        ('premature-confirmation', vault, '        // One atomic storage replacement',
         '        await workerClock("OFFLINE_CLOCK_COMMIT", id);\n        // One atomic storage replacement', 'retained worker expiry survives failed replacement'),
        ('unscoped-confirmation', worker, 'clock.sequence < committed.sequence', 'id !== data.id', 'delayed A confirmations'),
        ('unscoped-abort', worker, 'clocks.delete(data.id); port.postMessage(null); return;',
         'clocks.clear(); port.postMessage(null); return;', '300 aborted candidates'),
    ]
    for label, path, needle, replacement, selection in controls:
        worker.write_text(original_worker)
        vault.write_text(original_vault)
        text = path.read_text()
        assert text.count(needle) == 1, label
        path.write_text(text.replace(needle, replacement))
        command = ['node', str(root / 'node_modules/vitest/vitest.mjs'), 'run', 'src/features/offline/anchor-replacement.test.ts', '-t', selection]
        run = subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=90)
        output = run.stdout + run.stderr
        (evidence / f'negative-{label}.log').write_text(output + f'\nexit_code={run.returncode}\n')
        entry = {'control': label, 'exit_code': run.returncode, 'assertion_failure': 'AssertionError' in output,
                 'infrastructure_error': any(s in output for s in ['Test timed out', 'Unhandled', 'No test files found'])}
        results.append(entry)
        print(json.dumps(entry), flush=True)
        assert run.returncode == 1 and entry['assertion_failure'] and not entry['infrastructure_error'], entry
finally:
    shutil.rmtree(root)
    (evidence / 'negative-controls.json').write_text(json.dumps({'results': results, 'cleanup': not root.exists()}, indent=2) + '\n')
    print('[cleanup] ' + ('PASS' if not root.exists() else 'FAIL'), flush=True)
