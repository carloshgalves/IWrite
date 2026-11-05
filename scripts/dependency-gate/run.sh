#!/usr/bin/env bash
set -euo pipefail
if [[ $# -ne 3 ]]; then echo 'usage: run.sh BASE_DIR HEAD_DIR OUTPUT_DIR' >&2; exit 2; fi
base=$(realpath "$1"); head=$(realpath "$2"); out=$(realpath -m "$3")
script_dir=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out/base" "$out/head"
[[ $(trivy --version | head -1) == 'Version: 0.76.1' ]] || { echo 'Trivy version mismatch' >&2; exit 2; }
trivy image --download-db-only --no-progress
trivy version --format json > "$out/trivy-version.json"
python3 - "$out/trivy-version.json" <<'PY'
import datetime,json,sys
v=json.load(open(sys.argv[1])); db=v['VulnerabilityDB']; now=datetime.datetime.now(datetime.timezone.utc)
if v['Version'] != '0.76.1' or db['Version'] != 2: raise SystemExit('unexpected Trivy/database version')
for k in ('UpdatedAt','NextUpdate'):
    db[k]=datetime.datetime.fromisoformat(db[k].replace('Z','+00:00'))
if db['UpdatedAt'] > now + datetime.timedelta(minutes=5) or db['NextUpdate'] <= now:
    raise SystemExit('vulnerability database is expired or has an invalid timestamp')
PY
"$script_dir/test_scanner.sh"
for side in base head; do
  dir=${!side}
  (cd "$dir" && ./mvnw -B -ntp -s .mvn/local-settings.xml org.cyclonedx:cyclonedx-maven-plugin:2.9.1:makeBom -DincludeTestScope=true -DoutputFormat=json -DoutputDirectory="$out/$side" -DoutputName=maven.cdx)
  (cd "$dir" && ./mvnw -B -ntp -s .mvn/local-settings.xml org.cyclonedx:cyclonedx-maven-plugin:2.9.1:makeBom -DincludeTestScope=false -DoutputFormat=json -DoutputDirectory="$out/$side" -DoutputName=maven-production.cdx)
  (cd "$dir/web" && npm ci --ignore-scripts --include=dev --no-audit --no-fund)
  trivy fs --quiet --include-dev-deps --format cyclonedx --output "$out/$side/npm.cdx.json" --skip-db-update --skip-java-db-update --ignorefile '' "$dir/web/package-lock.json"
  trivy fs --quiet --format cyclonedx --output "$out/$side/npm-production.cdx.json" --skip-db-update --skip-java-db-update --ignorefile '' "$dir/web/package-lock.json"
  python3 "$script_dir/check_npm_inventory.py" "$dir/web/package-lock.json" "$out/$side/npm.cdx.json"
  for eco in maven maven-production npm npm-production; do
    trivy sbom --quiet --skip-db-update --skip-java-db-update --ignorefile '' --format json --output "$out/$side/$eco.report.json" "$out/$side/$eco.cdx.json"
  done
done
sha256sum "$out"/{base,head}/*.json "$out/trivy-version.json" > "$out/checksums.sha256"
python3 "$script_dir/compare.py" "$out"
