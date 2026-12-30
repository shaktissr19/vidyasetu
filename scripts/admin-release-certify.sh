#!/usr/bin/env bash
# Read-only production data checks. Authentication creates ordinary login sessions.
# Never use the disposable fixture password helper against production.
set -Eeuo pipefail
set +x
umask 077
API_BASE="${API_BASE:-https://vidyasetu.sbs/api/v1}"
API_BASE="${API_BASE%/}"
case "$API_BASE" in
  https://*|http://127.0.0.1:*/api/v1|http://localhost:*/api/v1) ;;
  *) echo "Use HTTPS or a loopback API URL." >&2; exit 2 ;;
esac
for cmd in curl jq; do command -v "$cmd" >/dev/null || { echo "$cmd is required" >&2; exit 2; }; done
BODY="$(mktemp)"
trap 'rm -f "$BODY"; unset TOKEN PASSWORD SUPER_TOKEN PLATFORM_TOKEN STUDENT_TOKEN' EXIT
PASS=0
FAIL=0
TOKEN=''
HTTP=''
record() {
  if [[ "$1" == ok ]]; then PASS=$((PASS+1)); printf 'PASS %s\n' "$2"
  else FAIL=$((FAIL+1)); printf 'FAIL %s\n' "$2" >&2; fi
}
get() {
  local path="$1"
  : > "$BODY"
  if [[ -n "$TOKEN" ]]; then
    HTTP="$(printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" | curl --config - -sS --max-time 30 -o "$BODY" -w '%{http_code}' "$API_BASE$path")" || HTTP=000
  else
    HTTP="$(curl -sS --max-time 30 -o "$BODY" -w '%{http_code}' "$API_BASE$path")" || HTTP=000
  fi
}
check() {
  local path="$1" filter="${2:-.success == true and .data != null}"
  get "$path"
  if [[ "$HTTP" == 200 ]] && jq -e "$filter" "$BODY" >/dev/null 2>&1; then record ok "$path"; else record fail "$path (HTTP $HTTP or unexpected response contract)"; fi
}
deny() {
  get "$1"
  if [[ "$HTTP" == "$2" ]]; then record ok "$1 denied ($2)"; else record fail "$1 expected $2, got $HTTP"; fi
}
login() {
  local role="$1" endpoint="$2" identifier PASSWORD response
  printf '\n%s account (email or username): ' "$role" >&2
  read -r identifier </dev/tty || return 1
  printf 'Password (hidden): ' >&2
  read -rs PASSWORD </dev/tty || return 1
  printf '\n' >&2
  # Supply the password on stdin, not in curl or jq command-line arguments.
  response="$(printf '%s\n%s' "$identifier" "$PASSWORD" | jq -Rsc 'split("\n") | {identifier:.[0],password:(.[1:]|join("\n")),deviceInfo:"vidyasetu-admin-release-certification"}' |
    curl -fsS --max-time 30 -X POST "$API_BASE/auth/$endpoint" -H 'Content-Type: application/json' --data-binary @-)" || return 1
  unset PASSWORD
  jq -er --arg role "$role" 'select(.success == true and .data.user.role == $role) | .data.accessToken | select(type=="string" and test("^[A-Za-z0-9._-]+$"))' <<< "$response"
}
session() {
  local role="$1" endpoint="$2" provided="$3"
  TOKEN="$provided"
  if [[ -z "$TOKEN" ]]; then TOKEN="$(login "$role" "$endpoint")" || { record fail "$role login (required)"; TOKEN=''; return 1; }; fi
  if [[ ! "$TOKEN" =~ ^[A-Za-z0-9._-]+$ ]]; then record fail "$role token format"; TOKEN=''; return 1; fi
}
envelope='.success == true and .data != null'
paged='.success == true and (.data|type=="array" and length<=1) and .meta.page==1 and .meta.limit==1 and .meta.total>=0 and .meta.hasPrev==false'
summary_filter='.success == true and (.data.total|type=="number") and (.data.total == (.data.active + .data.archived))'
echo "Admin release API certification: $API_BASE"
check '/public/learning/overview' '.success == true and (.data.grades|length==16)'
check '/public/learning/resources?limit=20' '.success == true and (.data|type=="array")'
deny /admin/learning/resources/summary 401
deny /admin/syllabus/options 401
if session SUPER_ADMIN platform-admin/login "${SUPER_TOKEN:-}"; then
  check /admin/me/permissions '.success == true and .data.role=="SUPER_ADMIN"'
  for path in /admin/analytics /admin/schools /admin/users /admin/content /admin/revenue /admin/audit /admin/config /admin/homepage /admin/public-pages/learn /admin/platform-admins /admin/support /admin/competitions /admin/groups /admin/grievances /admin/learning/options /admin/learning/pipeline/options /admin/learning/factory/options /admin/learning/factory/queue-counts /admin/learning/factory/source-review /admin/learning/creator/options /admin/learning/creator/discovery/runs /admin/learning/governance/options /admin/learning/governance/assets/coverage /admin/learning/governance/assets/analytics /admin/learning/coverage /admin/learning/imports/options /admin/learning/imports /admin/syllabus/documents/sources /admin/syllabus/documents; do check "$path" "$envelope"; done
  check /admin/syllabus/options '.success == true and (.data.grades|length==16) and (.data.versions|type=="array")'
  check /admin/syllabus/framework/coverage '.success == true and (.data|type=="array") and ((.data|length)==(.data|unique_by([.board_code,.academic_year,.medium,.grade_code,.subject_code])|length))'
  for endpoint in resources questions assessments concepts pipeline/queue governance/assets; do check "/admin/learning/$endpoint?page=1&limit=1" "$paged"; done
  check /admin/learning/resources/summary "$summary_filter"
  active=''
  if [[ "$HTTP" == 200 ]]; then active="$(jq -r '.data.active // empty' "$BODY")"; fi
  check '/admin/learning/resources?page=1&limit=1&search=&workflow=ACTIVE&publication=ALL&review=ALL&board=&class=&subject=&format=&language=&audience=' "$paged"
  if [[ -n "$active" && "$HTTP" == 200 && "$(jq -r '.meta.total // empty' "$BODY")" == "$active" ]]; then record ok "Library active summary matches UI filters"; else record fail "Library active summary differs from UI filters"; fi
fi
if session PLATFORM_ADMIN platform-admin/login "${PLATFORM_TOKEN:-}"; then
  check /admin/me/permissions '.success == true and .data.role=="PLATFORM_ADMIN" and (.data.permissions|type=="array")'
  permissions="$(jq -c '.data.permissions // []' "$BODY" 2>/dev/null || echo '[]')"
  check /admin/analytics
  for pair in 'SCHOOLS:/admin/schools' 'USERS:/admin/users' 'CONTENT_ANALYTICS:/admin/content' 'COMPETITIONS:/admin/competitions' 'SUPPORT:/admin/support'; do
    permission="${pair%%:*}"; path="${pair#*:}"
    if jq -e --arg p "$permission" 'index($p)!=null' <<< "$permissions" >/dev/null; then check "$path"; else deny "$path" 403; fi
  done
  for path in /admin/revenue /admin/audit /admin/config /admin/homepage /admin/public-pages/learn /admin/platform-admins /admin/learning/resources /admin/learning/pipeline/queue /admin/syllabus/options; do deny "$path" 403; done
fi
if session STUDENT login "${STUDENT_TOKEN:-}"; then
  check /student/dashboard '.success == true and .data.student != null'
  check /student/syllabus '.success == true and .data.profile != null and (.data.topics|type=="array")'
  for path in /admin/analytics /admin/users /admin/learning/resources /admin/syllabus/options; do deny "$path" 403; done
fi
printf '\nAdmin release API checks: %s passed, %s failed.\n' "$PASS" "$FAIL"
echo "Scope: authenticated API reads and authorization. No content records were modified. Browser, upload, external-source and publication journeys require separate verification."
[[ "$FAIL" == 0 ]]
