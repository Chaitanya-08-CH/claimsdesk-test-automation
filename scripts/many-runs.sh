#!/usr/bin/env bash
# Runs the full suite many times on one running ClaimsDesk. Stops at the first run that isn't clean.
# The number of workers changes from run to run, and with it which tests meet each other.
set -euo pipefail
cd "$(dirname "$0")/.."
runs=${1:-20}
for ((i = 1; i <= runs; i++)); do
  workers=$((i % 4 + 1))
  if ! output=$(RESULTS_FILE=results/many-runs.json npx playwright test --retries=0 --trace=off \
    --reporter=dot,./src/report/reporter.ts --workers=$workers 2>&1); then
    echo "$output"
    echo "Run $i of $runs failed."
    exit 1
  fi
  echo "Run $i of $runs, $workers workers:$(tail -n 1 <<<"$output")"
done
