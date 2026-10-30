"""Record an operator-controlled Linux host suspend; never suspend the host itself."""
import argparse
import json
import platform
import subprocess
import time
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--preflight', action='store_true')
parser.add_argument('--output', type=Path)
args = parser.parse_args()
if 'microsoft' in platform.release().lower() or not hasattr(time, 'CLOCK_BOOTTIME'):
    print('VALIDATION_BLOCKED_HOST: WSL guest clocks cannot certify physical-host suspension; collect Windows host power events or use native Linux.')
    raise SystemExit(2)
if args.preflight:
    print('Host clock preflight available; no suspend/resume has been performed.')
    raise SystemExit(0)
if not args.output:
    parser.error('--output required')
sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
def sample():
    return {'wall': time.time(), 'boottime': time.clock_gettime(time.CLOCK_BOOTTIME), 'monotonic': time.monotonic()}
before = sample()
args.output.write_text(json.dumps({'sha': sha, 'status': 'WAITING_FOR_OPERATOR', 'before': before}, indent=2))
print('Ready for operator-controlled host suspension; no sleep/clock/storage emulation.', flush=True)
# CLOCK_BOOTTIME includes real kernel suspend, CLOCK_MONOTONIC excludes it.
# A process pause, stopped browser or timer emulation cannot satisfy this check.
while time.monotonic() - before['monotonic'] < 1800:
    time.sleep(1)
    after = sample()
    suspended = (after['boottime'] - before['boottime']) - (after['monotonic'] - before['monotonic'])
    if suspended >= 3:
        args.output.write_text(json.dumps({'sha': sha, 'status': 'KERNEL_SUSPEND_OBSERVED', 'before': before, 'after': after, 'suspended_seconds': suspended}, indent=2))
        print('Kernel suspension recorded. This receipt alone does not certify application behavior.', flush=True)
        raise SystemExit(0)
print('VALIDATION_BLOCKED_HOST: no kernel suspension observed within 30 minutes.')
raise SystemExit(2)
