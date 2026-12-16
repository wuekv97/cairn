#!/usr/bin/env bash
# Run only this checkout's disposable Anvil and dashboard, on loopback.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/node_modules/.bin:$PATH"
export VITE_ANVIL_PORT="${VITE_ANVIL_PORT:-8545}"
export VITE_PORT="${VITE_PORT:-5173}"

node --input-type=module <<'JS'
import net from "node:net";
const ports = [process.env.VITE_ANVIL_PORT,process.env.VITE_PORT];
if (ports[0]===ports[1]) throw Error("Choose separate ports for Anvil and Vite.");
for (const raw of ports) {
  if (!/^[1-9]\d{3,4}$/.test(raw) || +raw>65535 || +raw<1024) throw Error("Use a port between 1024 and 65535.");
  const listener=net.createServer();
  await new Promise((resolve,reject) => listener.once("error",reject).listen(+raw,"127.0.0.1",resolve));
  listener.close();
}
JS

(cd contracts && forge build -q)
mkdir -p .local
scratch=$(mktemp -d .local/cairn.XXXXXXXX)
manifest=public/deployment.json
if [[ -f "$manifest" ]]; then cp "$manifest" "$scratch/saved"; fi
cleanup() {
  trap - EXIT
  trap '' HUP INT TERM
  for pid in "${vite_pid:-}" "${anvil_pid:-}"; do
    if [[ -n "$pid" ]]; then
      kill -TERM "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
  if [[ -f "$scratch/seed" ]] && cmp -s "$manifest" "$scratch/seed"; then
    if [[ -f "$scratch/saved" ]]; then cp "$scratch/saved" "$manifest"; else rm -f "$manifest"; fi
  fi
  rm -f "$scratch/seed" "$scratch/saved"
  if [[ -d "$scratch/web" ]]; then rm -rf "$scratch/web"; fi
  rmdir "$scratch"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
origin="http://127.0.0.1:$VITE_PORT"
anvil --silent --host 127.0.0.1 --port "$VITE_ANVIL_PORT" --chain-id 31337 \
  --allow-origin "$origin" --timestamp "$(( $(date +%s) - 604800 ))" > /dev/null 2>&1 &
anvil_pid=$!
ready=false
for attempt in {1..100}; do
  kill -0 "$anvil_pid"
  if curl --silent --max-time 1 -H 'Content-Type: application/json' \
      --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' \
      "http://127.0.0.1:$VITE_ANVIL_PORT" | grep -q '0x7a69'; then
    ready=true
    break
  fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then echo "Anvil startup timed out" >&2; exit 1; fi
kill -0 "$anvil_pid"
tsx scripts/deploy.ts
cp "$manifest" "$scratch/seed"
echo "Local test assets only. Open $origin, choose Launch app, then Connect wallet and Use local wallet."
if [[ ${1:-} == --test ]]; then
  vite build --outDir "$scratch/web"
  vite preview --outDir "$scratch/web" --host 127.0.0.1 --port "$VITE_PORT" --strictPort &
  vite_pid=$!
  export PLAYWRIGHT_BASE_URL=$origin
  for i in {1..100}; do
    kill -0 "$vite_pid"
    if curl --silent --fail "$origin/deployment.json" >/dev/null; then break; fi
    sleep .1
  done
  npm run keeper
  npm run test:ui
  exit
fi
vite --host 127.0.0.1 --port "$VITE_PORT" --strictPort &
vite_pid=$!
while kill -0 "$anvil_pid" 2>/dev/null && kill -0 "$vite_pid" 2>/dev/null; do sleep 1; done
echo 'Anvil or Vite exited unexpectedly.' >&2
exit 1
