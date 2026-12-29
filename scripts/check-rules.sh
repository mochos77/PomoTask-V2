#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
jar="${FIRESTORE_JAR:-${TMPDIR:-/tmp}/pomotask-firestore-1.19.8.jar}"
if [[ ! -f "$jar" ]]; then
  curl -fsSL https://storage.googleapis.com/firebase-preview-drop/emulator/cloud-firestore-emulator-v1.19.8.jar -o "$jar"
fi
echo "9d43599ed6151199e8d604dc87fac51218e49e5f3a48519b1ae560bbe5e3382d  $jar" | sha256sum -c -
if curl --silent --max-time 2 http://127.0.0.1:8912/ >/dev/null; then
  echo 'El puerto 8912 está ocupado. Cerrá el emulador de pruebas anterior.' >&2
  exit 1
fi
java -jar "$jar" --host 127.0.0.1 --port 8912 --project_id demo-pomo --rules firestore.rules >firestore-test.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..60}; do
  kill -0 "$pid" || { cat firestore-test.log; exit 1; }
  if curl -fs http://127.0.0.1:8912/ >/dev/null; then
    node --test tests/assignment.test.mjs tests/rules.test.mjs
    exit 0
  fi
  sleep 1
done
echo "No arrancó Firestore. Revisá firestore-test.log." >&2
exit 1
