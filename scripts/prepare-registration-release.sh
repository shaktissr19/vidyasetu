#!/usr/bin/env bash
# Explicit database change step; the native application deploy remains migration-free.
set -Eeuo pipefail
umask 077
PROJECT_DIR="${PROJECT_DIR:-/var/www/vidyasetu}"
BACKUP_DIR="${BACKUP_DIR:-/root/vidyasetu-backups}"
[[ $EUID -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
cd "$PROJECT_DIR"
for command_name in node psql pg_dump pg_restore; do command -v "$command_name" >/dev/null; done
[[ -s backend/.env && -d backend/node_modules/dotenv ]] || { echo 'Existing backend/.env and backend dependencies are required.' >&2; exit 1; }
mapfile -t database_settings < <(node <<'NODE'
const fs = require('fs');
const env = require('./backend/node_modules/dotenv').parse(fs.readFileSync('backend/.env'));
for (const value of [env.DB_HOST || '127.0.0.1', env.DB_PORT || '5432', env.DB_NAME || 'vidyasetu_db', env.DB_USER || 'postgres', env.DB_PASSWORD || '']) {
  if (/[\r\n]/.test(value)) process.exit(1);
  console.log(value);
}
NODE
)
[[ ${#database_settings[@]} -eq 5 && -n "${database_settings[4]}" ]] || { echo 'Database configuration is incomplete.' >&2; exit 1; }
[[ "${database_settings[0]}" == localhost || "${database_settings[0]}" == 127.0.0.1 ]] || { echo 'This procedure requires native local PostgreSQL.' >&2; exit 1; }
export PGPASSWORD="${database_settings[4]}"
PSQL=(psql -h "${database_settings[0]}" -p "${database_settings[1]}" -d "${database_settings[2]}" -U "${database_settings[3]}" -v ON_ERROR_STOP=1)
for table in users schools teachers parent_link_requests audit_log learning_resources learning_assessments learning_concepts learning_questions learning_source_intake learning_content_sources curriculum_subjects curriculum_units curriculum_topics; do
  [[ "$("${PSQL[@]}" -Atc "SELECT to_regclass('public.$table') IS NOT NULL;")" == t ]] || { echo "Baseline table $table is missing. Stop and review the older migration path." >&2; exit 1; }
done
mkdir -p "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/vidyasetu_before_registration_$(date +%Y%m%d_%H%M%S).dump"
pg_dump -h "${database_settings[0]}" -p "${database_settings[1]}" -d "${database_settings[2]}" -U "${database_settings[3]}" -Fc -f "$BACKUP_FILE"
test -s "$BACKUP_FILE"
pg_restore -l "$BACKUP_FILE" >/dev/null
printf 'Pre-migration backup: %s\n' "$BACKUP_FILE"

apply_if_missing() {
  local file="$1" invariant="$2"
  if [[ "$("${PSQL[@]}" -Atc "$invariant")" == t ]]; then
    printf 'Schema already present: %s\n' "$file"
  else
    printf 'Applying: %s\n' "$file"
    "${PSQL[@]}" -f "database/migrations/$file"
  fi
}
apply_if_missing 029_absence_school_calendar.sql "SELECT to_regclass('public.student_leave_requests') IS NOT NULL AND to_regclass('public.school_calendar_events') IS NOT NULL AND to_regclass('public.school_calendar_event_classes') IS NOT NULL;"
apply_if_missing 029_homework_student_notifications.sql "SELECT to_regclass('public.homework_assignments') IS NOT NULL AND to_regclass('public.homework_submissions') IS NOT NULL;"
apply_if_missing 030_staff_attendance_leave.sql "SELECT to_regclass('public.teacher_leave_requests') IS NOT NULL AND to_regclass('public.teacher_attendance') IS NOT NULL;"
apply_if_missing 031_school_transport_safety.sql "SELECT to_regclass('public.transport_vehicles') IS NOT NULL AND to_regclass('public.transport_routes') IS NOT NULL AND to_regclass('public.transport_stops') IS NOT NULL AND to_regclass('public.student_transport_assignments') IS NOT NULL AND to_regclass('public.transport_student_events') IS NOT NULL;"
apply_if_missing 032_student_records_certificates.sql "SELECT to_regclass('public.student_documents') IS NOT NULL AND to_regclass('public.student_document_requests') IS NOT NULL;"
apply_if_missing 027_student_concept_mastery_runtime.sql "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_assessment_concepts' AND column_name='evidence_role');"
apply_if_missing 036_learning_content_quality_governance.sql "SELECT to_regclass('public.learning_quality_gate_reviews') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_type WHERE typname='learning_cognitive_skill') AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_questions' AND column_name='misconception_code');"
apply_if_missing 037_diagnostic_assessment_intelligence.sql "SELECT to_regclass('public.student_learning_evidence') IS NOT NULL AND to_regclass('public.student_concept_intelligence') IS NOT NULL AND to_regclass('public.student_concept_misconceptions') IS NOT NULL AND to_regclass('public.learning_concept_prerequisites') IS NOT NULL;"
apply_if_missing 038_diagnostic_evidence_role_bridge.sql "SELECT EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE t.tgname='trg_learning_assessment_concept_evidence_role' AND NOT t.tgisinternal AND pg_get_functiondef(p.oid) LIKE '%DIAGNOSTIC%');"
apply_if_missing 039_personalized_adaptive_learning_v2.sql "SELECT to_regclass('public.student_adaptive_preferences') IS NOT NULL AND to_regclass('public.student_daily_learning_plans') IS NOT NULL AND to_regclass('public.student_daily_learning_plan_items') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='student_daily_learning_plan_items' AND column_name='evidence_snapshot');"
apply_if_missing 041_learning_support_v2.sql "SELECT to_regclass('public.learning_interventions') IS NOT NULL AND to_regclass('public.learning_intervention_students') IS NOT NULL AND to_regclass('public.ptm_sessions') IS NOT NULL AND to_regclass('public.ptm_slots') IS NOT NULL AND to_regclass('public.ptm_bookings') IS NOT NULL;"
apply_if_missing 043_school_module_finalization.sql "SELECT (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='notifications' AND column_name IN ('dedupe_key','action_path'))=2 AND EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='uq_notifications_user_dedupe');"
apply_if_missing 044_learning_entitlements_canonical_runtime.sql "SELECT to_regclass('public.learning_entitlements') IS NOT NULL AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('learning_resources','learning_assessments') AND column_name='access_requirement')=2;"
apply_if_missing 045_learning_ai_content_creator.sql "SELECT to_regclass('public.learning_creator_jobs') IS NOT NULL AND to_regclass('public.learning_creator_sources') IS NOT NULL AND to_regclass('public.learning_creator_outputs') IS NOT NULL;"
apply_if_missing 046_learning_creator_source_discovery.sql "SELECT to_regclass('public.learning_source_discovery_candidates') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_creator_jobs' AND column_name='submitted_to_learning_at');"
apply_if_missing 047_learning_source_registry_video_discovery.sql "SELECT to_regclass('public.learning_source_connectors') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_source_discovery_candidates' AND column_name='media_kind');"
apply_if_missing 048_learning_content_factory_foundation.sql "SELECT to_regclass('public.learning_content_packs') IS NOT NULL AND to_regclass('public.learning_content_pack_items') IS NOT NULL;"
apply_if_missing 049_learning_source_library_handoff.sql "SELECT (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_source_intake' AND column_name IN ('licence_verified_at','imported_resource_id'))=2;"
# Always reapply 050: its data normalization and duplicate-pair protection are idempotent.
"${PSQL[@]}" -f database/migrations/050_unified_registration_role_linking.sql
[[ "$("${PSQL[@]}" -Atc "SELECT to_regclass('public.teacher_school_requests') IS NOT NULL AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='parent_link_requests' AND column_name IN ('initiated_by','requested_by_user_id','student_confirmed_at','parent_confirmed_at','school_confirmed_at','reviewed_by'))=6;")" == t ]]
apply_if_missing 051_learning_content_pipeline.sql "SELECT to_regclass('public.learning_content_assets') IS NOT NULL AND to_regclass('public.learning_content_pipeline_events') IS NOT NULL AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_resources' AND column_name IN ('delivery_mode','rights_status','asset_id'))=3 AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_source_intake' AND column_name='category');"
[[ "$("${PSQL[@]}" -Atc "SELECT to_regclass('public.learning_content_assets') IS NOT NULL AND to_regclass('public.learning_content_pipeline_events') IS NOT NULL;")" == t ]] || { echo 'Content Pipeline migration 051 did not complete.' >&2; exit 1; }
apply_if_missing 052_learning_content_integration.sql "SELECT to_regclass('public.learning_resource_revisions') IS NOT NULL AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_resources' AND column_name IN ('difficulty','transcript','alt_text'))=3;"
apply_if_missing 053_verified_syllabus_workspace.sql "SELECT to_regclass('public.curriculum_topic_concepts') IS NOT NULL AND to_regclass('public.student_learning_preferences') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_versions' AND column_name='verified_at');"
apply_if_missing 054_syllabus_document_library.sql "SELECT to_regclass('public.syllabus_documents') IS NOT NULL AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='syllabus_documents' AND column_name IN ('outline','redistribution_allowed','source_url'))=3;"
apply_if_missing 055_syllabus_publication_progress.sql "SELECT to_regclass('public.student_syllabus_progress') IS NOT NULL AND to_regclass('public.syllabus_class_coverage') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_versions' AND column_name='publication_status');"
apply_if_missing 056_curriculum_framework_manager.sql "SELECT to_regclass('public.curriculum_chapters') IS NOT NULL AND to_regclass('public.curriculum_version_evidence') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_versions' AND column_name='source_hash');"
apply_if_missing 057_curriculum_topic_assets.sql "SELECT to_regclass('public.learning_asset_nodes') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_content_assets' AND column_name='original_file_name');"
apply_if_missing 058_learning_asset_governance_analytics.sql "SELECT to_regclass('public.learning_asset_review_assignments') IS NOT NULL AND to_regclass('public.learning_asset_usage_events') IS NOT NULL AND to_regclass('public.learning_asset_moderation') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='doubts' AND column_name='curriculum_topic_id');"
apply_if_missing 059_syllabus_content_handoff.sql "SELECT (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_source_intake' AND column_name='curriculum_topic_id')=1 AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_creator_jobs' AND column_name='curriculum_topic_id')=1 AND EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='idx_learning_resources_curriculum_topic');"
apply_if_missing 060_syllabus_e2e_manager.sql "SELECT (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='syllabus_documents' AND column_name IN ('original_filename','structured_outline','detected_grade_code','detected_subject','deleted_at','deleted_by'))=6 AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_versions' AND column_name='source_document_id') AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_topics' AND column_name='source_document_id') AND to_regclass('public.curriculum_topic_evidence') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='uq_syllabus_documents_live_checksum');"
apply_if_missing 061_youtube_verified_video_discovery.sql "SELECT EXISTS(SELECT 1 FROM learning_source_connectors WHERE code='YOUTUBE' AND provider='YOUTUBE') AND EXISTS(SELECT 1 FROM learning_content_sources WHERE code='YOUTUBE');"
apply_if_missing 062_homepage_content_and_platform_admins.sql "SELECT to_regclass('public.public_homepage_content') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname='user_role' AND e.enumlabel='PLATFORM_ADMIN') AND EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='uq_users_single_super_admin');"
apply_if_missing 063_public_page_content.sql "SELECT to_regclass('public.public_page_content') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='public_page_content' AND column_name IN ('page_slug','published_content','draft_content','version') GROUP BY table_name HAVING COUNT(*)=4);"
apply_if_missing 064_platform_admin_scoped_permissions.sql "SELECT to_regclass('public.platform_admin_permissions') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='platform_admin_permissions_pkey');"
apply_if_missing 065_public_content_revisions.sql "SELECT to_regclass('public.public_content_revisions') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='idx_public_content_revisions_page_version');"
apply_if_missing 066_school_academic_operations.sql "SELECT to_regclass('public.school_manual_assessments') IS NOT NULL AND to_regclass('public.school_manual_marks') IS NOT NULL AND to_regclass('public.school_term_reports') IS NOT NULL AND to_regclass('public.school_logo_images') IS NOT NULL AND to_regclass('public.school_enrollment_history') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='trg_snapshot_exam_attempt_class') AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='trg_school_enrollment_history');"
apply_if_missing 067_teacher_portal_workflows.sql "SELECT to_regclass('public.teacher_content_submissions') IS NOT NULL AND to_regclass('public.teacher_student_connections') IS NOT NULL AND to_regclass('public.teacher_connection_resources') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_constraint WHERE conname='platform_admin_permissions_permission_check' AND pg_get_constraintdef(oid) LIKE '%TEACHER_REVIEW%');"
[[ "$("${PSQL[@]}" -Atc "SELECT to_regclass('public.public_content_revisions') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='idx_public_content_revisions_page_version');")" == t ]] || { echo 'Public content revision migration 065 did not complete.' >&2; exit 1; }
"${PSQL[@]}" -f scripts/verify-curriculum-framework.sql
"${PSQL[@]}" -f scripts/verify-curriculum-assets.sql
unset PGPASSWORD
echo 'Registration, public page content, scoped Platform Admin permissions, Curriculum Framework and topic asset governance database preparation passed. Deploy using scripts/deploy-main-native.sh.'
