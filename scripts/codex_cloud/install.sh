#!/usr/bin/env bash
# Codex Cloud IWrite: repeatable dependency bootstrap (no sudo or production access).
set -Eeuo pipefail
cd "$(git rev-parse --show-toplevel)"
echo "[iwrite-cloud] HEAD: $(git rev-parse --short HEAD)"
# The published Codex environment stores Temurin 21 outside the default PATH.
# Reuse its prepared proxy/TLS-aware settings instead of demanding system javac.
maven_settings=".mvn/local-settings.xml"
if [ -f /workspace/iwrite-cloud/java-env.sh ]; then
  # shellcheck source=/dev/null
  source /workspace/iwrite-cloud/java-env.sh
  export PATH="${JAVA_HOME}/bin:$PATH"
fi
if [ -f /workspace/iwrite-cloud/settings.xml ]; then
  maven_settings="/workspace/iwrite-cloud/settings.xml"
fi

command -v java >/dev/null || { echo "BLOCKED_ENV: Java 21 JDK required"; exit 2; }
command -v javac >/dev/null || { echo "BLOCKED_ENV: JDK required, not just JRE"; exit 2; }
java_major="$(javac -version 2>&1 | awk '{split($2,v,"."); print v[1]}')"
if [ "$java_major" != "21" ]; then
  echo "BLOCKED_ENV: Java 21 required (found $java_major)"; exit 2
fi
command -v node >/dev/null || { echo "BLOCKED_ENV: Node.js required"; exit 2; }
command -v npm >/dev/null || { echo "BLOCKED_ENV: npm required"; exit 2; }
node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [ "$node_major" -lt 20 ]; then
  echo "BLOCKED_ENV: Node >=20 required (Node 24 preferred)"; exit 2
fi
if [ "$node_major" != 24 ]; then
  echo "NOTICE: Node $node_major found; Node 24 preferred for parity with Dockerfile"
fi
echo "[iwrite-cloud] Installing pinned frontend dependencies"
(cd web && npm ci --no-audit --no-fund)
echo "[iwrite-cloud] Warming Maven dependencies (without tests or services)"
chmod +x ./mvnw
./mvnw -s "$maven_settings" -B -q -DskipTests dependency:go-offline
echo "[iwrite-cloud] INSTALL_OK. No database or production service started."
