-- Preserve institutional student identity and immutable exam/term history.
BEGIN;
CREATE TABLE IF NOT EXISTS school_enrollment_history (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  school_id uuid NOT NULL REFERENCES schools(id),
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id uuid REFERENCES school_classes(id),
  class_name text, section text, academic_year varchar(10) NOT NULL,
  roll_number text, status text NOT NULL,
  ended_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_school_enrollment_history_student ON school_enrollment_history(student_id,academic_year,ended_at DESC);
CREATE OR REPLACE FUNCTION record_school_enrollment_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.school_id IS NOT NULL AND COALESCE(to_jsonb(OLD)->>'school_link_status','APPROVED')='APPROVED' AND
     (OLD.school_id,OLD.class_id,OLD.academic_year,OLD.status,to_jsonb(OLD)->>'school_link_status')
       IS DISTINCT FROM (NEW.school_id,NEW.class_id,NEW.academic_year,NEW.status,to_jsonb(NEW)->>'school_link_status') THEN
    INSERT INTO school_enrollment_history(school_id,student_id,class_id,class_name,section,academic_year,roll_number,status)
    SELECT OLD.school_id,OLD.id,OLD.class_id,sc.class_name,sc.section,OLD.academic_year,OLD.roll_number,OLD.status::text
    FROM (SELECT 1) d LEFT JOIN school_classes sc ON sc.id=OLD.class_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_school_enrollment_history ON students;
CREATE TRIGGER trg_school_enrollment_history BEFORE UPDATE ON students FOR EACH ROW EXECUTE FUNCTION record_school_enrollment_history();

ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS class_id_at_attempt uuid REFERENCES school_classes(id);
ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS class_name_at_attempt text;
ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS section_at_attempt text;
ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS academic_year_at_attempt varchar(10);
ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS class_snapshot_source text;
CREATE OR REPLACE FUNCTION snapshot_exam_attempt_class() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT sc.id,sc.class_name,sc.section,sc.academic_year INTO
    NEW.class_id_at_attempt,NEW.class_name_at_attempt,NEW.section_at_attempt,NEW.academic_year_at_attempt
  FROM students st JOIN school_classes sc ON sc.id=st.class_id AND sc.school_id=st.school_id
  WHERE st.id=NEW.student_id AND st.school_id=NEW.school_id AND COALESCE(to_jsonb(st)->>'school_link_status','APPROVED')='APPROVED';
  IF NEW.class_id_at_attempt IS NOT NULL THEN NEW.class_snapshot_source := 'AT_ATTEMPT'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_snapshot_exam_attempt_class ON exam_attempts;
CREATE TRIGGER trg_snapshot_exam_attempt_class BEFORE INSERT ON exam_attempts FOR EACH ROW EXECUTE FUNCTION snapshot_exam_attempt_class();
-- A same-session legacy match is inferred, not guaranteed historical evidence.
UPDATE exam_attempts ea SET class_id_at_attempt=sc.id,class_name_at_attempt=sc.class_name,
  section_at_attempt=sc.section,academic_year_at_attempt=sc.academic_year,class_snapshot_source='LEGACY_INFERRED'
FROM students st JOIN school_classes sc ON sc.id=st.class_id AND sc.school_id=st.school_id, exams e
WHERE ea.student_id=st.id AND ea.school_id=st.school_id AND e.id=ea.exam_id
 AND ea.class_snapshot_source IS NULL AND sc.academic_year ~ '^20[0-9]{2}-[0-9]{2}$'
 AND to_char(e.start_time AT TIME ZONE 'Asia/Kolkata' - interval '3 months','YYYY')=left(sc.academic_year,4)
 AND (cardinality(e.class_names)=0 OR sc.class_name=ANY(e.class_names));
CREATE INDEX IF NOT EXISTS idx_exam_attempt_class_snapshot ON exam_attempts(school_id,class_id_at_attempt);

CREATE TABLE IF NOT EXISTS school_manual_assessments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  school_id uuid NOT NULL REFERENCES schools(id), class_id uuid NOT NULL REFERENCES school_classes(id),
  academic_year varchar(10) NOT NULL, class_name text NOT NULL, section text NOT NULL,
  title varchar(200) NOT NULL, subject_code varchar(20) NOT NULL REFERENCES subjects(code),
  term varchar(20) NOT NULL CHECK(term IN ('TERM_1','TERM_2','ANNUAL')),
  assessment_date date NOT NULL, max_marks numeric(8,2) NOT NULL CHECK(max_marks>0),
  status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PUBLISHED')),
  created_by uuid NOT NULL REFERENCES users(id), published_by uuid REFERENCES users(id), published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_school_manual_scope ON school_manual_assessments(school_id,academic_year,class_id);
CREATE TABLE IF NOT EXISTS school_manual_marks (
  assessment_id uuid NOT NULL REFERENCES school_manual_assessments(id),
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  student_name text NOT NULL, roll_number text,
  marks numeric(8,2) CHECK(marks>=0), absent boolean NOT NULL DEFAULT false,
  remarks varchar(500) NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(assessment_id,student_id), CHECK(NOT absent OR marks IS NULL)
);
CREATE TABLE IF NOT EXISTS school_term_reports (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  school_id uuid NOT NULL REFERENCES schools(id), student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES school_classes(id), academic_year varchar(10) NOT NULL,
  term varchar(20) NOT NULL CHECK(term IN ('TERM_1','TERM_2','ANNUAL')),
  snapshot jsonb NOT NULL, remarks varchar(1000) NOT NULL DEFAULT '',
  published_by uuid NOT NULL REFERENCES users(id), published_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(school_id,student_id,class_id,academic_year,term)
);
CREATE TABLE IF NOT EXISTS school_logo_images (
  school_id uuid PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK(media_type IN ('image/png','image/jpeg','image/webp')),
  image_data bytea NOT NULL CHECK(octet_length(image_data) BETWEEN 1 AND 1048576),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
