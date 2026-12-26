#!/usr/bin/env bash
# Never deploys, never writes Meyu data. A failed run makes GitHub email the person who set the schedule.
set -euo pipefail

: "${MEYU_URL:?}"
[[ "$MEYU_URL" =~ ^https://[a-zA-Z0-9.-]+$ ]]
ref=${SUPABASE_PROJECT_REF:-}
token=${SUPABASE_ACCESS_TOKEN:-}
problem=

# Sets http (000 when no response arrived) and body.
supabase() {
  local answer
  answer=$(curl --silent --connect-timeout 10 --max-time 60 --header "Authorization: Bearer $token" --write-out '\n%{http_code}' \
    "$@") || answer=$'\n000'
  http=${answer##*$'\n'}
  body=${answer%$'\n'*}
}

restore_if_paused() {
  local project="https://api.supabase.com/v1/projects/$ref" status requested= deadline=$((SECONDS + 20 * 60))
  while (( SECONDS < deadline )); do
    supabase "$project"
    case "$http" in
      200) ;;
      401|403|404) problem="Supabase refused the access token (HTTP $http). Create a new one and update SUPABASE_ACCESS_TOKEN."; return ;;
      *) sleep 20; continue ;;
    esac
    status=$(jq -r '.status // "UNKNOWN"' <<< "$body")
    case "$status" in
      ACTIVE_HEALTHY) echo "Supabase project is active."; return ;;
      INACTIVE)
        if [[ -z "$requested" ]]; then
          supabase --request POST "$project/restore"
          if [[ "$http" == 2* ]]; then
            requested=yes
            echo "Supabase project was paused. Restoring it."
          elif [[ "$http" =~ ^(401|402|403)$ ]]; then
            problem="Supabase did not allow the restore (HTTP $http). Restore the project in the dashboard."
            return
          fi
        fi ;;
    esac
    sleep 20
  done
  problem="Supabase project is not ready (status ${status:-unknown}). Check the dashboard."
}

if [[ -z "$token" ]]; then
  echo "SUPABASE_ACCESS_TOKEN is not set, so a paused project cannot be restored automatically."
elif [[ ! "$ref" =~ ^[a-z0-9]{20}$ ]]; then
  problem="SUPABASE_PROJECT_REF must be the 20-character project reference."
else
  restore_if_paused
fi

# A sleeping server starts, loads its data from the database and only then answers UP.
ready=
deadline=$((SECONDS + 10 * 60))
while (( SECONDS < deadline )); do
  if curl --silent --fail --connect-timeout 10 --max-time 90 "$MEYU_URL/healthz" >/dev/null; then ready=yes; break; fi
  sleep 15
done
[[ -n "$ready" ]] && echo "Meyu is ready." || problem="${problem:+$problem }Meyu did not become ready. Check the Render log."

[[ -z "$problem" ]] || { echo "::error::$problem"; exit 1; }
