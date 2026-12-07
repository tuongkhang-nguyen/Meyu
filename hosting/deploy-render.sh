#!/usr/bin/env bash
set -euo pipefail

: "${MEYU_URL:?}" "${MEYU_SECRET:?}" "${RENDER_SERVICE_ID:?}" "${RENDER_API_KEY:?}" "${GITHUB_SHA:?}"
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ && "$MEYU_URL" =~ ^https://[a-zA-Z0-9.-]+$ && "$RENDER_SERVICE_ID" =~ ^srv-[a-zA-Z0-9]+$ ]]
target="$GITHUB_SHA"
meyu="$MEYU_URL/api/admin/deployment"
render="https://api.render.com/v1/services/$RENDER_SERVICE_ID"
call() {
  local token=$1
  shift
  curl --silent --show-error --fail --connect-timeout 10 --max-time 80 --header "Authorization: Bearer $token" "$@"
}

require_recovery_enabled() {
  call "$RENDER_API_KEY" "$render/env-vars/QUEST_DEPLOYMENT_RECOVERY" |
    jq -e '(.envVar // .).value == "true"' >/dev/null || {
      echo "Set QUEST_DEPLOYMENT_RECOVERY=true on the Render service before running this workflow." >&2
      exit 1
    }
}

service=$(call "$RENDER_API_KEY" "$render")
jq -e 'if .autoDeployTrigger == null then .autoDeploy == "no" else .autoDeployTrigger == "off" end' <<< "$service" >/dev/null
require_recovery_enabled
curl --silent --show-error --fail --max-time 80 "$MEYU_URL/healthz" >/dev/null
job=$(call "$MEYU_SECRET" --request POST "$meyu/$target/backup")
backup_deadline=$((SECONDS + 25 * 60))
while :; do
  state=$(jq -er '.state' <<< "$job")
  case "$state" in
    VERIFIED) break ;;
    FAILED|BLOCKED) jq -r '.error // "DEPLOYMENT_BACKUP_FAILED"' <<< "$job" >&2; exit 1 ;;
    PREPARING) ;;
    *) echo "Unexpected backup status" >&2; exit 1 ;;
  esac
  (( SECONDS < backup_deadline )) || { echo "Backup status is unresolved. Inspect the old instance before retrying." >&2; exit 1; }
  sleep 10
  job=$(call "$MEYU_SECRET" "$meyu/$target/backup")
done
jq -e --arg sha "$target" '.target == $sha and .operationId == $sha' <<< "$job" >/dev/null
backup=$(jq -er '.backupId | strings | select(length > 0)' <<< "$job")
file=$(jq -er '.fileId | strings | select(length > 0)' <<< "$job")

# A lost response after dispatch is ambiguous. Do not send a second deploy request or release the old instance.
require_recovery_enabled
call "$MEYU_SECRET" --request POST "$meyu/$target/dispatch" >/dev/null
payload=$(jq -cn --arg sha "$target" '{commitId:$sha}')
deployment=$(call "$RENDER_API_KEY" --header 'Content-Type: application/json' --data "$payload" "$render/deploys")
id=$(jq -er '.id | strings | select(test("^dep-[a-zA-Z0-9]+$"))' <<< "$deployment")
echo "Render deployment $id for $target"
deploy_deadline=$((SECONDS + 40 * 60))
while (( SECONDS < deploy_deadline )); do
  deployment=$(call "$RENDER_API_KEY" "$render/deploys/$id")
  jq -e --arg sha "$target" '.commit.id == $sha' <<< "$deployment" >/dev/null
  case "$(jq -er '.status' <<< "$deployment")" in
    live)
      if recovery=$(call "$MEYU_SECRET" "$meyu/recovery") &&
        jq -e --arg sha "$target" --arg backup "$backup" --arg file "$file" '
          .state == "RESTORED" and .commit == $sha and .operationId == $sha and .backupId == $backup and .fileId == $file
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
