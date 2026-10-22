#!/usr/bin/env bash
# Non-mutating preflight for an OCI Always Free ARM64 worker for IWrite.
# Does not install packages, access cloud APIs, use credentials or change state.
set -euo pipefail

echo "== OCI IWrite preflight (read-only) =="
arch="$(uname -m)"
echo "CPU architecture: $arch"
case "$arch" in
  aarch64|arm64) echo "ARM64: yes" ;;
  *) echo "NO-GO: expected Oracle A1 ARM64, got $arch" >&2; exit 2 ;;
esac

cpu="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo unknown)"
ram_mb="$(awk '/^MemTotal:/ {printf "%.0f", $2 / 1024}' /proc/meminfo)"
disk_free_mb="$(df -Pm . | awk 'NR == 2 {print $4}')"
printf 'Visible processors: %s\nRAM (MiB): %s\nFree disk here (MiB): %s\n' \
  "$cpu" "$ram_mb" "$disk_free_mb"

if [[ "$ram_mb" =~ ^[0-9]+$ ]] && (( ram_mb < 4096 )); then
  echo "WARNING: memory < 4 GiB; Java+Next tests may exhaust RAM"
fi
if [[ "$disk_free_mb" =~ ^[0-9]+$ ]] && (( disk_free_mb < 8192 )); then
  echo "WARNING: < 8 GiB free disk; Docker/Playwright/Gradle artifacts need headroom"
fi

for program in git python3 node npm java docker curl; do
  if command -v "$program" >/dev/null 2>&1; then
    case "$program" in
      java) report="$(java -version 2>&1 | head -n 1)" ;;
      docker) report="$(docker --version 2>&1 | head -n 1)" ;;
      *) report="$("$program" --version 2>&1 | head -n 1)" ;;
    esac
    printf '%-8s FOUND  %s\n' "$program" "$report"
  else
    printf '%-8s MISSING (installation not attempted)\n' "$program"
  fi
done

echo "NOTE: Check Java 21, Node 24 and multi-arch container digests separately."
echo "NOTE: This script cannot confirm Oracle billing eligibility, GPU quota, or runner isolation."
echo "END: inventory collected only; this is not an operational GO."
