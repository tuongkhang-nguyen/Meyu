#!/usr/bin/env bash
set -euo pipefail

: "${MEYU_URL:?}" "${MEYU_SECRET:?}" "${RENDER_SERVICE_ID:?}" "${RENDER_API_KEY:?}" "${GITHUB_SHA:?}"
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ && "$MEYU_URL" =~ ^https://[a-zA-Z0-9.-]+$ && "$RENDER_SERVICE_ID" =~ ^srv-[a-zA-Z0-9]+$ ]]
target="$GITHUB_SHA"
meyu="$MEYU_URL/api/admin/deployment"
render="https://api.render.com/v1/services/$RENDER_SERVICE_ID"
fail() { echo "$*" >&2; exit 1; }

call() {
  local token=$1
  shift
  curl --silent --show-error --fail --connect-timeout 10 --max-time 80 --header "Authorization: Bearer $token" "$@"
}

# Only for reads: one lost response must not abandon a backup or deployment that is still running.
read_from() { call "$@" --retry 5 --retry-delay 5 --retry-connrefused; }

# Sets http (000 when no response arrived) and body, so Meyu's error code is reported instead of being discarded.
ask_meyu() {
  local answer
  answer=$(curl --silent --show-error --connect-timeout 10 --max-time 80 --header "Authorization: Bearer $MEYU_SECRET" \
    --write-out '\n%{http_code}' "$@") || answer=$'\n000'
  http=${answer##*$'\n'}
  body=${answer%$'\n'*}
}
meyu_error() { jq -r '.code // "none"' <<< "$body" 2>/dev/null || echo none; }

require_recovery_enabled() {
  read_from "$RENDER_API_KEY" "$render/env-vars/QUEST_DEPLOYMENT_RECOVERY" |
    jq -e '(.envVar // .).value == "true"' >/dev/null ||
    fail "Set QUEST_DEPLOYMENT_RECOVERY=true on the Render service before running this workflow."
}

# Drive outcomes that keep Meyu write-locked although a later attempt can succeed.
temporary_error() { [[ "$1" =~ ^CLOUD_BACKUP_(REMOTE|NETWORK|TIMEOUT)$ ]]; }

# Meyu refuses to dispatch a FAILED backup, so this workflow cannot have deployed that commit.
# Also rule out a deploy started from the Render dashboard before unlocking the running instance.
release_failed() {
  local commit=$1 try reply
  read_from "$RENDER_API_KEY" "$render/deploys?limit=100" | jq -e --arg sha "$commit" '
    [.[] | (.deploy // .) | select(.commit.id == $sha)
      | select(.status | IN("build_failed", "update_failed", "pre_deploy_failed", "canceled", "deactivated") | not)]
    | length == 0' >/dev/null ||
    fail "Render has an active deploy of $commit. Meyu stays write-locked; inspect Render before releasing it."
  for try in 1 2 3 4 5 6; do
    ask_meyu --request POST --header 'Content-Type: application/json' --data '{"confirmedInactive":true}' "$meyu/$commit/release"
    reply="HTTP $http, $(meyu_error)"
    [[ "$http" == 204 ]] && { echo "Released the write lock of the failed backup $commit."; return; }
    # Meyu denies this for a FAILED backup only when it already lifted the lock itself.
    [[ "$http" == 409 && "$(meyu_error)" == DEPLOYMENT_RELEASE_DENIED ]] && return
    # The release may have succeeded even though its response was lost.
    ask_meyu "$meyu/$commit/backup"
    [[ "$http" == 404 && "$(meyu_error)" == DEPLOYMENT_UNKNOWN ]] && return
    sleep 20
  done
  fail "Could not release the write lock of $commit (release answered $reply). HTTP 500 usually means Google Drive rejected Meyu. Do not restart Render; run hosting/Test-GoogleDrive.ps1 to see why."
}

# An earlier run may have left the running instance locked by its failed backup.
release_earlier_failure() {
  local commit
  while read -r commit; do
    ask_meyu "$meyu/$commit/backup"
    if [[ "$http" == 200 ]] && jq -e '.state == "FAILED"' <<< "$body" >/dev/null &&
      temporary_error "$(jq -r '.error // ""' <<< "$body")"; then
      release_failed "$commit"
      return
    fi
  done < <(git rev-list --max-count=30 "$target")
  fail "Meyu is write-locked by a backup or deployment that needs a manual check. See hosting/meyu-deployment.md."
}

request_backup() {
  local try
  for try in 1 2 3 4 5 6; do
    # Repeating this request is safe: Meyu returns the job it already started for this commit.
    ask_meyu --request POST "$meyu/$target/backup"
    case "$http" in
      202) job=$body; return ;;
      409) [[ "$(meyu_error)" == DEPLOYMENT_WRITE_LOCKED ]] || break
        release_earlier_failure
        continue ;;
      000|502|503|504) ;;
      *) break ;;
    esac
    sleep 15
  done
  fail "Meyu did not start the backup (HTTP $http, $(meyu_error))."
}

service=$(read_from "$RENDER_API_KEY" "$render")
jq -e 'if .autoDeployTrigger == null then .autoDeploy == "no" else .autoDeployTrigger == "off" end' <<< "$service" >/dev/null ||
  fail "Turn Auto-Deploy off on the Render service before running this workflow."
require_recovery_enabled
curl --silent --show-error --fail --max-time 80 --retry 5 --retry-delay 10 --retry-connrefused "$MEYU_URL/healthz" >/dev/null

backup_deadline=$((SECONDS + 25 * 60))
attempt=1
request_backup
while :; do
  state=$(jq -er '.state' <<< "$job")
  case "$state" in
    VERIFIED) break ;;
    FAILED)
      error=$(jq -r '.error // "DEPLOYMENT_BACKUP_FAILED"' <<< "$job")
      echo "Backup attempt $attempt failed: $error" >&2
      temporary_error "$error" || fail "This needs a fix before retrying. See hosting/meyu-deployment.md."
      release_failed "$target"
      (( attempt < 4 && SECONDS + 120 < backup_deadline )) ||
        fail "Google Drive kept failing. Nothing was deployed and Meyu accepts edits again. Check the Meyu log for 'Google Drive rejected'."
      sleep $((attempt * 30))
      attempt=$((attempt + 1))
      request_backup
      continue ;;
    BLOCKED) fail "$(jq -r '.error // "DEPLOYMENT_BACKUP_FAILED"' <<< "$job")" ;;
    PREPARING) ;;
    *) fail "Unexpected backup status" ;;
  esac
  (( SECONDS < backup_deadline )) || fail "Backup status is unresolved. Inspect the old instance before retrying."
  sleep 10
  job=$(read_from "$MEYU_SECRET" "$meyu/$target/backup")
done
jq -e --arg sha "$target" '.target == $sha and .operationId == $sha' <<< "$job" >/dev/null
backup=$(jq -er '.backupId | strings | select(length > 0)' <<< "$job")
file=$(jq -er '.fileId | strings | select(length > 0)' <<< "$job")

require_recovery_enabled
# HTTP 500 means Meyu could not check Drive and claimed nothing. Any other unexpected answer is ambiguous.
for try in 1 2 3 4 5; do
  ask_meyu --request POST "$meyu/$target/dispatch"
  [[ "$http" == 500 ]] || break
  sleep $((try * 10))
done
[[ "$http" == 204 ]] || fail "Meyu did not allow the deployment (HTTP $http, $(meyu_error)). It stays write-locked."

# A lost response after dispatch is ambiguous. Do not send a second deploy request or release the old instance.
payload=$(jq -cn --arg sha "$target" '{commitId:$sha}')
deployment=$(call "$RENDER_API_KEY" --header 'Content-Type: application/json' --data "$payload" "$render/deploys")
id=$(jq -er '.id | strings | select(test("^dep-[a-zA-Z0-9]+$"))' <<< "$deployment")
echo "Render deployment $id for $target"
deploy_deadline=$((SECONDS + 40 * 60))
while (( SECONDS < deploy_deadline )); do
  deployment=$(read_from "$RENDER_API_KEY" "$render/deploys/$id")
  jq -e --arg sha "$target" '.commit.id == $sha' <<< "$deployment" >/dev/null
  case "$(jq -er '.status' <<< "$deployment")" in
    live)
      if recovery=$(call "$MEYU_SECRET" "$meyu/recovery") &&
        jq -e --arg sha "$target" --arg backup "$backup" --arg file "$file" '
          (.state == "RESTORED" or .state == "DATABASE") and .commit == $sha and .operationId == $sha and .backupId == $backup and .fileId == $file
        ' <<< "$recovery" >/dev/null &&
        curl --silent --show-error --fail --max-time 30 "$MEYU_URL/healthz" >/dev/null; then
        echo "The tested commit is ready and restored the verified deployment backup."
        exit 0
      fi
      ;;
    build_failed|update_failed|pre_deploy_failed|canceled|deactivated)
      echo "Render deployment ended without verified recovery. Inspect $id before releasing the old instance." >&2
      exit 1 ;;
  esac
  sleep 15
done
echo "Deployment or recovery is unresolved. The old instance remains write-locked." >&2
exit 1
