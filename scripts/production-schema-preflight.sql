\set ON_ERROR_STOP on

SELECT
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema='public'
      AND table_name='parent_link_requests'
      AND column_name IN (
        'initiated_by',
        'requested_by_user_id',
        'student_confirmed_at',
        'parent_confirmed_at',
        'school_confirmed_at',
        'reviewed_by'
      ))=6
  AND (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema='public'
      AND table_name='learning_source_intake'
      AND column_name IN ('licence_verified_at','imported_resource_id','category'))=3
  AND (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema='public'
      AND table_name='learning_resources'
      AND column_name IN ('delivery_mode','rights_status','asset_id','difficulty','transcript','alt_text'))=6
  AND to_regclass('public.learning_resource_grades') IS NOT NULL
  AND to_regclass('public.student_daily_learning_plans') IS NOT NULL
  AND to_regclass('public.student_daily_learning_plan_items') IS NOT NULL
  AND to_regclass('public.student_adaptive_preferences') IS NOT NULL
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='student_daily_learning_plan_items' AND column_name='evidence_snapshot')
  AND to_regclass('public.learning_asset_nodes') IS NOT NULL
  AND to_regclass('public.learning_asset_moderation') IS NOT NULL
  AND to_regclass('public.curriculum_topic_concepts') IS NOT NULL
  AND to_regclass('public.student_learning_preferences') IS NOT NULL
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_versions' AND column_name='verified_at')
  AND to_regclass('public.learning_content_assets') IS NOT NULL
  AND to_regclass('public.learning_content_pipeline_events') IS NOT NULL
  AND to_regclass('public.syllabus_documents') IS NOT NULL
  AND to_regclass('public.curriculum_chapters') IS NOT NULL
  AND to_regclass('public.curriculum_version_evidence') IS NOT NULL
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_versions' AND column_name='source_hash')
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_source_intake' AND column_name='curriculum_topic_id')
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_creator_jobs' AND column_name='curriculum_topic_id')
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='learning_resources' AND column_name='curriculum_topic_id')
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='syllabus_documents' AND column_name='structured_outline')
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='syllabus_documents' AND column_name='deleted_at')
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_versions' AND column_name='source_document_id')
  AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='curriculum_topics' AND column_name='source_document_id')
  AND to_regclass('public.curriculum_topic_evidence') IS NOT NULL
  AND EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='uq_syllabus_documents_live_checksum')
  AND (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema='public'
      AND table_name IN ('learning_resources','learning_assessments')
      AND column_name='access_requirement')=2;
