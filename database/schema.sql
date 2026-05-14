-- Student Management: normalized schema (PostgreSQL)
-- students: core fields; optional self-reference for parent/guardian (same table)
-- marks: atomic rows per (student, subject) — 3NF; FK to students

CREATE TABLE IF NOT EXISTS students (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(255) NOT NULL,
    email       VARCHAR(255) NOT NULL,
    age         INTEGER NOT NULL,
    parent_id   INTEGER REFERENCES students (id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT students_age_chk CHECK (age > 0 AND age < 150),
    CONSTRAINT students_email_uniq UNIQUE (email)
);

CREATE INDEX IF NOT EXISTS idx_students_parent_id ON students (parent_id);
CREATE INDEX IF NOT EXISTS idx_students_name ON students (name);

CREATE TABLE IF NOT EXISTS marks (
    id          SERIAL PRIMARY KEY,
    student_id  INTEGER NOT NULL REFERENCES students (id) ON DELETE CASCADE,
    subject     VARCHAR(120) NOT NULL,
    score       NUMERIC(5, 2) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT marks_score_chk CHECK (score >= 0 AND score <= 100),
    CONSTRAINT marks_student_subject_uniq UNIQUE (student_id, subject)
);

CREATE INDEX IF NOT EXISTS idx_marks_student_id ON marks (student_id);
