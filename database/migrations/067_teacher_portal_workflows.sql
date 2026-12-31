BEGIN;
ALTER TABLE platform_admin_permissions DROP CONSTRAINT IF EXISTS platform_admin_permissions_permission_check;
ALTER TABLE platform_admin_permissions ADD CONSTRAINT platform_admin_permissions_permission_check
 CHECK (permission IN ('SCHOOLS','USERS','CONTENT_ANALYTICS','COMPETITIONS','SUPPORT','TEACHER_REVIEW'));
CREATE TABLE IF NOT EXISTS teacher_content_submissions (
 id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
 teacher_user_id uuid NOT NULL REFERENCES users(id),
 title varchar(300) NOT NULL,
 subject_id uuid NOT NULL REFERENCES subjects(id),
 grade_number smallint NOT NULL CHECK (grade_number BETWEEN 1 AND 12),
 topic varchar(300) NOT NULL,
 board_code varchar(30) NOT NULL REFERENCES education_boards(code),
 media_type varchar(12) NOT NULL CHECK (media_type IN ('ARTICLE','PDF','AUDIO','VIDEO')),
 body text,
 storage_key text,
 mime_type varchar(120),
 status varchar(16) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','REJECTED','PUBLISHED')),
 review_note text,
 reviewed_by uuid REFERENCES users(id),
 resource_id uuid UNIQUE REFERENCES learning_resources(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (status <> 'PUBLISHED' OR resource_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_teacher_content_owner ON teacher_content_submissions(teacher_user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS verified_independent_guardians (
 student_user_id uuid NOT NULL REFERENCES users(id),
 guardian_user_id uuid NOT NULL REFERENCES users(id),
 verified_by uuid NOT NULL REFERENCES users(id),
 PRIMARY KEY(student_user_id,guardian_user_id)
);
CREATE TABLE IF NOT EXISTS teacher_student_connections (
 id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
 teacher_user_id uuid NOT NULL REFERENCES users(id),
 student_user_id uuid NOT NULL REFERENCES users(id),
 school_id uuid REFERENCES schools(id),
 class_id uuid REFERENCES school_classes(id),
 subject_code varchar(20) NOT NULL,
 student_consented boolean NOT NULL DEFAULT false,
 teacher_consented boolean NOT NULL DEFAULT false,
 school_consented boolean NOT NULL DEFAULT false,
 guardian_required boolean NOT NULL DEFAULT true,
 guardian_consented boolean NOT NULL DEFAULT false,
 platform_approved boolean NOT NULL DEFAULT false,
 status varchar(16) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACTIVE','REJECTED','REVOKED')),
 review_note text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_connection_open ON teacher_student_connections(teacher_user_id,student_user_id,subject_code) WHERE status IN ('PENDING','ACTIVE');
CREATE TABLE IF NOT EXISTS teacher_connection_resources (
 connection_id uuid NOT NULL REFERENCES teacher_student_connections(id),
 resource_id uuid NOT NULL REFERENCES learning_resources(id),
 shared_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(connection_id,resource_id)
);
COMMIT;
