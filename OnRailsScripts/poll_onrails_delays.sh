#!/usr/bin/env bash
set -euo pipefail

BASE_URL="https://onrails.azurewebsites.net"
ACCESS_TOKEN="fd100d34-4c99-454f-9628-7bac6f58c616"

CRS_LIST=("CLJ" "BTN" "RDG" "GTW" "HXX")
NUM_ROWS=10
INTERVAL_SECONDS=300

echo "Starting OnRails delay polling..."

while true; do
  echo "----------------------------------------"
  date

  for CRS in "${CRS_LIST[@]}"; do
    echo "Checking ${CRS}..."

    URL="${BASE_URL}/delays/${CRS}/to/LON/${NUM_ROWS}?accessToken=${ACCESS_TOKEN}&expand=true"

    # Get HTTP code separately and keep body clean.
    BODY_FILE="$(mktemp)"
    HTTP_CODE="$(curl -sS -o "$BODY_FILE" -w "%{http_code}" \
      -H "Accept: application/json" \
      "$URL" || true)"

    BODY="$(cat "$BODY_FILE")"
    rm -f "$BODY_FILE"

    if [[ "$HTTP_CODE" != "200" ]]; then
      echo "❌ HTTP $HTTP_CODE for ${CRS}. Body (first 120 chars): ${BODY:0:120}"
      continue
    fi

    if [[ -z "$BODY" ]]; then
      echo "❌ Empty body for ${CRS}"
      continue
    fi

    FIRST_CHAR="${BODY:0:1}"
    if [[ "$FIRST_CHAR" != "{" && "$FIRST_CHAR" != "[" ]]; then
      echo "❌ Non-JSON response for ${CRS}. Body (first 120 chars): ${BODY:0:120}"
      continue
    fi

    COUNT="$(printf '%s' "$BODY" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(len(d.get("delayedTrains") or []))')"

    if [[ "$COUNT" -gt 0 ]]; then
      MESSAGE="🚨 OnRails delay detected ${CRS} -> LON (delayedTrains=${COUNT})"
      echo "$MESSAGE"
      osascript -e "display notification \"${MESSAGE}\" with title \"OnRails Delay Alert\""
    else
      echo "${CRS}: OK"
    fi
  done

  echo "Sleeping ${INTERVAL_SECONDS}s..."
  sleep "$INTERVAL_SECONDS"
done
