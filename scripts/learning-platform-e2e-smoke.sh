#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/lib/e2e-password-session.sh"
set -Eeuo pipefail

API_BASE="${API_BASE:-http://127.0.0.1:5000/api/v1}"
ADMIN_MOBILE="${ADMIN_MOBILE:-9000000000}"

fail() { printf 'FAILED: %s\n' "$*" >&2; exit 1; }
log() { printf '\n==> %s\n' "$*"; }

advance_resource() {
  local resource_id="$1"
  shift
  local status response
  for status in "$@"; do
    response="$(curl -fsS -X PATCH "$API_BASE/admin/learning/resources/$resource_id/status" \
      -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
      -d "{\"status\":\"$status\",\"note\":\"CI governed review transition\"}")"
    [[ "$(jq -r '.data.review_status' <<< "$response")" == "$status" ]] \
      || fail "Resource $resource_id did not transition to $status"
  done
}

assert_quality_blocks_approval() {
  local resource_id="$1"
  local code
  code="$(curl -sS -o /tmp/quality-blocked-approval.json -w '%{http_code}' -X PATCH \
    "$API_BASE/admin/learning/resources/$resource_id/status" \
    -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d '{"status":"APPROVED","note":"CI expects incomplete content to remain blocked"}')"
  [[ "$code" == "400" ]] || fail "Incomplete resource approval must be quality-blocked; got HTTP $code"
}

log "Public Learning overview"
OVERVIEW="$(curl -fsS "$API_BASE/public/learning/overview")"
[[ "$(jq -r '.success' <<< "$OVERVIEW")" == "true" ]] || fail "Learning overview unsuccessful"
(( $(jq -r '.data.totalResources' <<< "$OVERVIEW") >= 8 )) || fail "Expected starter public learning resources"
(( $(jq -r '.data.originalResources' <<< "$OVERVIEW") >= 8 )) || fail "Expected VidyaSetu Original starter resources"
(( $(jq -r '.data.boards | length' <<< "$OVERVIEW") >= 10 )) || fail "Cross-board registry is incomplete"
[[ "$(jq -r '.data.grades | length' <<< "$OVERVIEW")" == "16" ]] || fail "Expected Pre-Nursery through Class 12 grade coverage"
jq -e '.data.grades | any(.code=="PRE_NURSERY") and any(.code=="CLASS_8") and any(.code=="CLASS_12")' <<< "$OVERVIEW" >/dev/null || fail "Global grade catalogue is incomplete"

log "Concurrent catalogue-read stability"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
for i in 1 2 3 4 5 6; do
  curl -fsS "$API_BASE/public/learning/overview" > "$TMP_DIR/overview-$i.json" &
  curl -fsS "$API_BASE/public/learning/resources?grade=CLASS_8&limit=60" > "$TMP_DIR/class8-$i.json" &
done
wait
for i in 1 2 3 4 5 6; do
  [[ "$(jq -r '.success' "$TMP_DIR/overview-$i.json")" == "true" ]] || fail "Concurrent overview request $i failed"
  [[ "$(jq -r '.data.grades | length' "$TMP_DIR/overview-$i.json")" == "16" ]] || fail "Concurrent overview request $i returned incomplete grades"
  [[ "$(jq -r '.success' "$TMP_DIR/class8-$i.json")" == "true" ]] || fail "Concurrent Class 8 request $i failed"
  jq -e '.data | all(((.grade_codes // []) | index("CLASS_8")) != null or (((.grade_codes // []) | length) == 0 and .class_min == null and .class_max == null))' "$TMP_DIR/class8-$i.json" >/dev/null \
    || fail "Class 8 response $i leaked a resource outside its grade contract"
done

log "Featured public motivation / life-skills resources"
RESOURCES="$(curl -fsS "$API_BASE/public/learning/resources?featured=true&limit=20")"
[[ "$(jq -r '.success' <<< "$RESOURCES")" == "true" ]] || fail "Public resources endpoint unsuccessful"
jq -e '.data | any(.category == "MOTIVATION")' <<< "$RESOURCES" >/dev/null || fail "Motivation resource missing"
jq -e '.data | any(.category == "WORK_ETHIC")' <<< "$RESOURCES" >/dev/null || fail "Work ethic resource missing"
jq -e '.data | any(.category == "SOCIAL_RESPONSIBILITY")' <<< "$RESOURCES" >/dev/null || fail "Social responsibility resource missing"

log "Public original article detail"
ARTICLE="$(curl -fsS "$API_BASE/public/learning/resources/progress-not-perfection")"
[[ "$(jq -r '.data.source_code' <<< "$ARTICLE")" == "VIDYASETU_ORIGINAL" ]] || fail "Original source metadata missing"
[[ "$(jq -r '.data.licence' <<< "$ARTICLE")" == "VIDYASETU_ORIGINAL" ]] || fail "Original licence metadata missing"
[[ -n "$(jq -r '.data.body_markdown // empty' <<< "$ARTICLE")" ]] || fail "Original article body missing"

log "NROER source governance defaults"
SOURCES="$(curl -fsS "$API_BASE/public/learning/sources")"
[[ "$(jq -r '.data[] | select(.code=="NROER") | .requires_item_license_check' <<< "$SOURCES")" == "true" ]] || fail "NROER item-level licence verification must be required"
[[ "$(jq -r '.data[] | select(.code=="NROER") | .allow_rehosting_default' <<< "$SOURCES")" == "false" ]] || fail "NROER rehosting must default to false"

log "Authenticate disposable Super Admin with password"
LOGIN="$(vidya_e2e_session "$ADMIN_MOBILE" SUPER_ADMIN)"
TOKEN="$(jq -er '.data.accessToken' <<< "$LOGIN")"

log "Admin list paging and summary contract"
for endpoint in resources questions assessments concepts pipeline/queue governance/assets; do
  page="$(curl -fsS "$API_BASE/admin/learning/$endpoint?page=1&limit=1" -H "Authorization: Bearer $TOKEN")"
  jq -e '.success and (.data|length<=1) and (.meta.page==1) and (.meta.limit==1) and (.meta.total>=0) and (.meta.hasPrev==false)' <<< "$page" >/dev/null || fail "Paging contract failed for $endpoint"
  code="$(curl -sS -o /dev/null -w '%{http_code}' "$API_BASE/admin/learning/$endpoint?page=1&limit=101" -H "Authorization: Bearer $TOKEN")"
  [[ "$code" == "400" ]] || fail "Invalid page limit was not rejected for $endpoint"
done
summary="$(curl -fsS "$API_BASE/admin/learning/resources/summary" -H "Authorization: Bearer $TOKEN")"
jq -e '.success and (.data.total == (.data.active + .data.archived))' <<< "$summary" >/dev/null || fail "Library summary count mismatch"
active="$(curl -fsS "$API_BASE/admin/learning/resources?page=1&limit=1&workflow=ACTIVE" -H "Authorization: Bearer $TOKEN")"
[[ "$(jq -r '.meta.total' <<< "$active")" == "$(jq -r '.data.active' <<< "$summary")" ]] || fail "Library active total mismatch"
log "Verify Library filters and syllabus coverage"
filtered="$(curl -fsS "$API_BASE/admin/learning/resources?page=1&limit=25&search=&workflow=ACTIVE&publication=ALL&review=ALL&board=&class=&subject=&format=&language=&audience=" -H "Authorization: Bearer $TOKEN")"
[[ "$(jq -r '.meta.total' <<< "$filtered")" == "$(jq -r '.data.active' <<< "$summary")" ]] || fail "Library UI filter contract differs from active total"
for params in 'grade=NURSERY' 'format=ARTICLE&language=en&audience=PUBLIC'; do
  result="$(curl -fsS "$API_BASE/admin/learning/resources?page=1&limit=25&$params" -H "Authorization: Bearer $TOKEN")"
  jq -e '.success and (.meta.total>=0)' <<< "$result" >/dev/null || fail "Resource filtering failed: $params"
done
coverage="$(curl -fsS "$API_BASE/admin/syllabus/framework/coverage" -H "Authorization: Bearer $TOKEN")"
jq -e '.success and (.data|length>0) and ((.data|length)==(.data|unique_by([.board_code,.academic_year,.medium,.grade_code,.subject_code])|length))' <<< "$coverage" >/dev/null || fail "Syllabus coverage must return one row per scope"
code="$(curl -sS -o /tmp/discovered-contract.json -w '%{http_code}' -X POST "$API_BASE/admin/learning/creator/discovery/candidates/00000000-0000-4000-8000-000000000000/add-to-library" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"visibility":"REGISTERED","accessRequirement":"REGISTERED","permissionConfirmed":true}')"
[[ "$code" == "404" ]] || fail "Add-to-library API should accept the UI payload and reach candidate lookup; got HTTP $code"
code="$(curl -sS -o /dev/null -w '%{http_code}' "$API_BASE/admin/learning/resources/summary")"
[[ "$code" == "401" || "$code" == "403" ]] || fail "Unauthenticated summary allowed"


log "Learning Studio options"
OPTIONS="$(curl -fsS "$API_BASE/admin/learning/options" -H "Authorization: Bearer $TOKEN")"
jq -e '.data.sources | any(.code=="VIDYASETU_ORIGINAL")' <<< "$OPTIONS" >/dev/null || fail "VidyaSetu Original source missing"
jq -e '.data.boards | any(.code=="CBSE") and any(.code=="UPMSP")' <<< "$OPTIONS" >/dev/null || fail "Expected board options missing"

log "Create incomplete original cross-board article as DRAFT"
SLUG="ci-learning-$(date +%s)-$RANDOM"
CREATE_PAYLOAD="$(jq -n --arg slug "$SLUG" '{
  title:"CI Learning Resource",
  summary:"Disposable Learning Platform E2E resource",
  bodyMarkdown:"## Learn\nThis is a disposable CI-created original resource.",
  resourceType:"ARTICLE",
  category:"STUDY_SKILLS",
  visibility:"PUBLIC",
  reviewStatus:"DRAFT",
  language:"en",
  classMin:8,
  classMax:10,
  sourceCode:"VIDYASETU_ORIGINAL",
  licence:"VIDYASETU_ORIGINAL",
  boardCodes:["CBSE","UPMSP"],
  publicSlug:$slug
}')"
CREATED="$(curl -fsS -X POST "$API_BASE/admin/learning/resources" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d "$CREATE_PAYLOAD")"
RESOURCE_ID="$(jq -er '.data.id' <<< "$CREATED")"
[[ -n "$RESOURCE_ID" ]] || fail "Learning Studio did not return a resource id"

log "Reject skipped DRAFT -> PUBLISHED transition"
SKIP_CODE="$(curl -sS -o /tmp/skipped-publication.json -w '%{http_code}' -X PATCH "$API_BASE/admin/learning/resources/$RESOURCE_ID/status" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"status":"PUBLISHED","note":"CI must prove review stages cannot be skipped"}')"
[[ "$SKIP_CODE" == "400" ]] || fail "DRAFT -> PUBLISHED must be rejected; got HTTP $SKIP_CODE"

log "Old review stages still work, but Learning 2.0 quality gates prevent incomplete approval"
advance_resource "$RESOURCE_ID" SUBMITTED ACADEMIC_REVIEW
assert_quality_blocks_approval "$RESOURCE_ID"
READINESS="$(curl -fsS "$API_BASE/admin/learning/readiness/RESOURCE/$RESOURCE_ID" -H "Authorization: Bearer $TOKEN")"
jq -e '.success == true and .data.readyForApproval == false and (.data.blockers | length > 0)' <<< "$READINESS" >/dev/null \
  || fail "Readiness endpoint must explain why incomplete content cannot be approved"
PUBLIC_CODE="$(curl -sS -o /tmp/unpublished-learning.json -w '%{http_code}' "$API_BASE/public/learning/resources/$SLUG")"
[[ "$PUBLIC_CODE" == "404" ]] || fail "Incomplete review content must not be public; got HTTP $PUBLIC_CODE"

log "Reject unsafe NROER import without attribution"
BAD_CODE="$(curl -sS -o /tmp/bad-nroer.json -w '%{http_code}' -X POST "$API_BASE/admin/learning/resources" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Unsafe NROER copy","resourceType":"EXTERNAL_LINK","category":"ACADEMIC","visibility":"PUBLIC","sourceCode":"NROER","sourceUrl":"https://nroer.gov.in/","externalUrl":"https://nroer.gov.in/","licence":"CC_BY_SA","boardCodes":["COMMON"]}')"
[[ "$BAD_CODE" == "400" ]] || fail "NROER resource without attribution must be rejected; got HTTP $BAD_CODE"

log "Create governed NROER external reference as DRAFT"
NROER_SLUG="ci-nroer-$(date +%s)-$RANDOM"
NROER_PAYLOAD="$(jq -n --arg slug "$NROER_SLUG" '{
  title:"CI NROER Reference",
  summary:"Disposable governed NROER link",
  resourceType:"EXTERNAL_LINK",
  category:"ACADEMIC",
  visibility:"PUBLIC",
  reviewStatus:"DRAFT",
  language:"en",
  classMin:8,
  classMax:8,
  sourceCode:"NROER",
  sourceUrl:"https://nroer.gov.in/",
  externalUrl:"https://nroer.gov.in/",
  attributionText:"NROER / CIET-NCERT test attribution; licence verified for this disposable CI reference.",
  licence:"CC_BY_SA",
  boardCodes:["COMMON"],
  publicSlug:$slug
}')"
NROER_CREATED="$(curl -fsS -X POST "$API_BASE/admin/learning/resources" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d "$NROER_PAYLOAD")"
[[ "$(jq -r '.success' <<< "$NROER_CREATED")" == "true" ]] || fail "Governed NROER reference creation failed"
NROER_ID="$(jq -er '.data.id' <<< "$NROER_CREATED")"
advance_resource "$NROER_ID" SUBMITTED ACADEMIC_REVIEW
assert_quality_blocks_approval "$NROER_ID"

printf '\nLearning Platform Phase 1 regression smoke passed under Learning 2.0 governance.\n'
