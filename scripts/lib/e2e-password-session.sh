#!/usr/bin/env bash
# Shared authentication for disposable E2E fixtures. Never use against production.
vidya_e2e_session() {
  local identifier="$1" role="$2" device="${3:-vidyasetu-e2e}" endpoint response
  : "${VIDYASETU_E2E_PASSWORD:?Set the disposable E2E fixture password}"
  : "${API_BASE:?Set API_BASE}"
  case "$role" in
    SUPER_ADMIN|PLATFORM_ADMIN) endpoint=platform-admin/login ;;
    STUDENT|PARENT|TEACHER|SCHOOL_ADMIN) endpoint=login ;;
    *) echo "Unsupported E2E role: $role" >&2; return 1 ;;
  esac
  response="$(jq -nc --arg i "$identifier" --arg p "$VIDYASETU_E2E_PASSWORD" --arg d "$device" '{identifier:$i,password:$p,deviceInfo:$d}' |
    curl -fsS -X POST "$API_BASE/auth/$endpoint" -H 'Content-Type: application/json' --data-binary @-)" || return
  jq -e --arg role "$role" '.success == true and .data.user.role == $role and (.data.accessToken | length > 20)' <<<"$response" >/dev/null || {
    echo "E2E authentication failed for expected role $role" >&2
    return 1
  }
  printf '%s\n' "$response"
}
