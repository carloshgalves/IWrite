"""Exercise the real collector HTTP boundary; emit no captured payloads."""
import gzip
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

root = Path.cwd()
source = (root / 'scripts/testing/offline-telemetry-collector.py').read_text()
sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
canaries = [b'SYNTHETIC_OFFLINE_MANUSCRIPT_CANARY_304', b'SYNTHETIC_PRIVATE_TITLE_304',
            b'synthetic offline passphrase', b'synthetic collector credential']

def probe(text, directory):
    path = directory / 'collector.py'
    path.write_text(text)
    with socket.socket() as reserved:
        reserved.bind(('127.0.0.1', 0))
        port = reserved.getsockname()[1]
    endpoint = f'http://127.0.0.1:{port}'
    process = None
    try:
        process = subprocess.Popen([sys.executable, str(path), str(port), str(directory / 'summary.json')],
            env={**os.environ, 'IWRITE_TEST_SHA': sha, 'IWRITE_DEMO_AUTOR_A_PASSWORD': canaries[-1].decode()},
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            if process.poll() is not None:
                raise RuntimeError('Collector exited before readiness')
            try:
                with urllib.request.urlopen(endpoint, timeout=1) as response:
                    state = json.load(response)
                break
            except OSError:
                time.sleep(0.05)
        else:
            raise RuntimeError('Collector readiness timeout')
        assert state['leaks'] == 0
        for signal in ['traces', 'logs']:
            for index, canary in enumerate(canaries):
                compressed = index % 2 == 1
                request = urllib.request.Request(endpoint + '/v1/' + signal,
                    data=gzip.compress(canary) if compressed else canary,
                    headers={'Content-Type': 'application/x-protobuf',
                             'Content-Encoding': 'gzip' if compressed else 'identity'})
                with urllib.request.urlopen(request, timeout=2) as response:
                    assert response.status == 200
                with urllib.request.urlopen(endpoint, timeout=2) as response:
                    current = json.load(response)
                assert current['leaks'] == state['leaks'] + 1, 'Normal OTLP path missed a synthetic leak'
                state = current
        assert state['negative_control_detected'] is False
        with urllib.request.urlopen(urllib.request.Request(endpoint + '/negative-control',
                data=b' '.join(canaries[:3])), timeout=2) as response:
            assert response.status == 200
        with urllib.request.urlopen(endpoint, timeout=2) as response:
            current = json.load(response)
        assert current['leaks'] == 8 and current['negative_control_detected']
        return {'leaks_detected': current['leaks'], 'negative_channel_detected': True}
    finally:
        if process is not None:
            if process.poll() is None:
                process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
            assert process.poll() is not None

variants = {
    'disabled-normal-leak-counter': ("state['leaks'] += matches", "state['leaks'] += 0"),
    'gzip-not-decoded': ('body = gzip.decompress(body)', 'body = body'),
    'credential-canaries-omitted': ("CANARIES += [os.environ[key].encode()", "CANARIES += [b'nonmatching-fixture'] if True else [os.environ[key].encode()"),
}
results = {'base_sha': sha, 'collector_sha256': hashlib.sha256(source.encode()).hexdigest()}
with tempfile.TemporaryDirectory(prefix='iwrite-304-collector-controls-') as temporary:
    directory = Path(temporary)
    results['positive'] = probe(source, directory)
    for name, (old, new) in variants.items():
        assert old in source
        try:
            probe(source.replace(old, new, 1), directory)
        except AssertionError:
            results[name] = 'EXPECTED_ASSERTION_FAILURE'
        else:
            raise AssertionError('Negative control was not detected: ' + name)
results['cleanup'] = 'PASS: four collector processes stopped; temporary directory removed'
output = root / 'target/issue-304-resume/collector-controls.json'
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(results, indent=2) + '\n')
print(json.dumps(results, indent=2))
