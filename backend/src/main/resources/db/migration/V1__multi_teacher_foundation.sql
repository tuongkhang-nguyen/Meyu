REVOKE ALL ON SCHEMA meyu FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON SCHEMA meyu FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON SCHEMA meyu FROM authenticated';
    END IF;
END $$;

CREATE TABLE meyu.teachers (
    id uuid PRIMARY KEY,
    display_name varchar(100) NOT NULL,
    avatar_key varchar(80),
    status varchar(12) NOT NULL CHECK (status IN ('ACTIVE','LOCKED','ARCHIVED')),
    migration_only boolean NOT NULL DEFAULT false CHECK (NOT migration_only OR status <> 'ACTIVE'),
    credential_version bigint NOT NULL DEFAULT 0 CHECK (credential_version >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE meyu.teacher_credentials (
    teacher_id uuid PRIMARY KEY REFERENCES meyu.teachers (id),
    public_selector varchar(128) NOT NULL UNIQUE,
    secret_hash text NOT NULL CHECK (length(secret_hash) > 0),
    changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE meyu.teacher_sessions (
    id uuid PRIMARY KEY,
    teacher_id uuid NOT NULL REFERENCES meyu.teachers (id),
    token_hash varchar(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    credential_version bigint NOT NULL CHECK (credential_version >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    revoked_at timestamptz
);
CREATE INDEX teacher_sessions_expiry ON meyu.teacher_sessions (teacher_id, expires_at);
CREATE TABLE meyu.admins (
    id uuid PRIMARY KEY,
    login_selector varchar(128) NOT NULL UNIQUE,
    secret_hash text NOT NULL CHECK (length(secret_hash) > 0),
    credential_version bigint NOT NULL DEFAULT 0 CHECK (credential_version >= 0),
    status varchar(12) NOT NULL CHECK (status IN ('ACTIVE','LOCKED','ARCHIVED')),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE meyu.admin_sessions (
    id uuid PRIMARY KEY,
    admin_id uuid NOT NULL REFERENCES meyu.admins (id),
    token_hash varchar(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    credential_version bigint NOT NULL CHECK (credential_version >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    revoked_at timestamptz
);
CREATE INDEX admin_sessions_expiry ON meyu.admin_sessions (admin_id, expires_at);

CREATE TABLE meyu.image_assets (
    teacher_id uuid NOT NULL REFERENCES meyu.teachers (id),
    id uuid NOT NULL,
    object_key text NOT NULL UNIQUE CHECK (object_key = 'teachers/' || teacher_id || '/images/' || id || '.png'),
    sha256 varchar(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    bytes bigint NOT NULL CHECK (bytes > 0),
    mime_type varchar(40) NOT NULL CHECK (mime_type = 'image/png'),
    width integer NOT NULL CHECK (width > 0),
    height integer NOT NULL CHECK (height > 0),
    status varchar(12) NOT NULL CHECK (status IN ('STAGED', 'READY', 'FAILED', 'DELETING')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (teacher_id, id),
    UNIQUE (teacher_id, sha256)
);
CREATE TABLE meyu.image_aliases (
    teacher_id uuid NOT NULL REFERENCES meyu.teachers (id),
    id uuid NOT NULL,
    key varchar(80) NOT NULL CHECK (key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'),
    name text NOT NULL,
    tags text NOT NULL,
    position integer NOT NULL CHECK (position >= 0),
    image_id uuid NOT NULL,
    original_image_id uuid,
    legacy_image_id uuid,
    legacy_original_id uuid,
    PRIMARY KEY (teacher_id, id),
    UNIQUE (teacher_id, position),
    FOREIGN KEY (teacher_id, image_id) REFERENCES meyu.image_assets (teacher_id, id),
    FOREIGN KEY (teacher_id, original_image_id) REFERENCES meyu.image_assets (teacher_id, id)
);
CREATE UNIQUE INDEX image_aliases_owner_ci_key ON meyu.image_aliases (teacher_id, lower(key COLLATE "C"));
CREATE INDEX image_aliases_asset ON meyu.image_aliases (teacher_id, image_id);
CREATE INDEX image_aliases_original ON meyu.image_aliases (teacher_id, original_image_id);
CREATE TABLE meyu.system_logo_assets (
    id uuid PRIMARY KEY,
    object_key text NOT NULL UNIQUE CHECK (object_key = 'system/logos/' || id || '.png'),
    sha256 varchar(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    bytes bigint NOT NULL CHECK (bytes > 0),
    mime_type varchar(40) NOT NULL CHECK (mime_type = 'image/png'),
    width integer NOT NULL CHECK (width > 0),
    height integer NOT NULL CHECK (height > 0)
);
CREATE TABLE meyu.system_settings (
    id smallint PRIMARY KEY CHECK (id = 1),
    appearance jsonb NOT NULL CHECK (jsonb_typeof(appearance) = 'object'),
    logo_id uuid REFERENCES meyu.system_logo_assets (id),
    revision bigint NOT NULL CHECK (revision >= 0),
    storage_generation uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE meyu.curricula (
    teacher_id uuid NOT NULL REFERENCES meyu.teachers (id),
    id uuid NOT NULL,
    code varchar(80) NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'),
    title varchar(100) NOT NULL,
    revision bigint NOT NULL CHECK (revision >= 0),
    updated_at timestamptz NOT NULL,
    fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
    cover_image_id uuid,
    PRIMARY KEY (teacher_id, id),
    FOREIGN KEY (teacher_id, cover_image_id) REFERENCES meyu.image_assets (teacher_id, id)
);
CREATE UNIQUE INDEX curricula_owner_ci_code ON meyu.curricula (teacher_id, lower(code COLLATE "C"));
CREATE INDEX curricula_owner_updated ON meyu.curricula (teacher_id, updated_at DESC, id);
CREATE TABLE meyu.curriculum_units (
    teacher_id uuid NOT NULL,
    curriculum_id uuid NOT NULL,
    id uuid NOT NULL,
    code varchar(80) COLLATE "C" NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'),
    position integer NOT NULL CHECK (position >= 0),
    fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
    image_id uuid,
    PRIMARY KEY (teacher_id, curriculum_id, id),
    UNIQUE (teacher_id, curriculum_id, code),
    UNIQUE (teacher_id, curriculum_id, position),
    FOREIGN KEY (teacher_id, curriculum_id) REFERENCES meyu.curricula (teacher_id, id),
    FOREIGN KEY (teacher_id, image_id) REFERENCES meyu.image_assets (teacher_id, id)
);
CREATE TABLE meyu.curriculum_lessons (
    teacher_id uuid NOT NULL,
    curriculum_id uuid NOT NULL,
    id uuid NOT NULL,
    unit_id uuid NOT NULL,
    code varchar(80) COLLATE "C" NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'),
    position integer NOT NULL CHECK (position >= 0),
    fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
    PRIMARY KEY (teacher_id, curriculum_id, id),
    UNIQUE (teacher_id, curriculum_id, code),
    UNIQUE (teacher_id, curriculum_id, position),
    FOREIGN KEY (teacher_id, curriculum_id, unit_id) REFERENCES meyu.curriculum_units (teacher_id, curriculum_id, id)
);
CREATE INDEX curriculum_lessons_by_unit ON meyu.curriculum_lessons (teacher_id, curriculum_id, unit_id, position);
CREATE TABLE meyu.curriculum_content (
    teacher_id uuid NOT NULL,
    curriculum_id uuid NOT NULL,
    id uuid NOT NULL,
    kind varchar(12) NOT NULL CHECK (kind IN ('VOCABULARY','GRAMMAR','PHONICS','SENTENCE')),
    code varchar(80) COLLATE "C" NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'),
    position integer NOT NULL CHECK (position >= 0),
    fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
    image_id uuid,
    grammar_id uuid CHECK (grammar_id IS NULL OR kind = 'SENTENCE'),
    grammar_kind varchar(12) GENERATED ALWAYS AS ('GRAMMAR') STORED,
    PRIMARY KEY (teacher_id, curriculum_id, id),
    UNIQUE (teacher_id, curriculum_id, id, kind),
    UNIQUE (teacher_id, curriculum_id, kind, code),
    UNIQUE (teacher_id, curriculum_id, kind, position),
    FOREIGN KEY (teacher_id, curriculum_id) REFERENCES meyu.curricula (teacher_id, id),
    FOREIGN KEY (teacher_id, image_id) REFERENCES meyu.image_assets (teacher_id, id),
    FOREIGN KEY (teacher_id, curriculum_id, grammar_id, grammar_kind) REFERENCES meyu.curriculum_content (teacher_id, curriculum_id, id, kind)
);
CREATE TABLE meyu.curriculum_content_lessons (
    teacher_id uuid NOT NULL,
    curriculum_id uuid NOT NULL,
    content_id uuid NOT NULL,
    curriculum_lesson_id uuid NOT NULL,
    position integer NOT NULL CHECK (position >= 0),
    PRIMARY KEY (teacher_id, curriculum_id, content_id, curriculum_lesson_id),
    UNIQUE (teacher_id, curriculum_id, content_id, position),
    FOREIGN KEY (teacher_id, curriculum_id, content_id) REFERENCES meyu.curriculum_content (teacher_id, curriculum_id, id),
    FOREIGN KEY (teacher_id, curriculum_id, curriculum_lesson_id) REFERENCES meyu.curriculum_lessons (teacher_id, curriculum_id, id)
);
CREATE INDEX curriculum_links_by_lesson ON meyu.curriculum_content_lessons (teacher_id, curriculum_id, curriculum_lesson_id);
CREATE TABLE meyu.lessons (
    teacher_id uuid NOT NULL REFERENCES meyu.teachers (id),
    id uuid NOT NULL,
    name varchar(100) NOT NULL,
    note varchar(500) NOT NULL,
    revision bigint NOT NULL CHECK (revision >= 0),
    updated_at timestamptz NOT NULL,
    legacy_empty_draft boolean NOT NULL DEFAULT false,
    PRIMARY KEY (teacher_id, id)
);
CREATE INDEX lessons_owner_updated ON meyu.lessons (teacher_id, updated_at DESC, id);
CREATE TABLE meyu.lesson_cards (
    teacher_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    position integer NOT NULL CHECK (position >= 0),
    word varchar(100) NOT NULL,
    meaning varchar(160) NOT NULL,
    read_prompt varchar(240) NOT NULL,
    picture_kind varchar(12),
    picture_value varchar(80),
    image_id uuid,
    PRIMARY KEY (teacher_id, lesson_id, position),
    FOREIGN KEY (teacher_id, lesson_id) REFERENCES meyu.lessons (teacher_id, id),
    FOREIGN KEY (teacher_id, image_id) REFERENCES meyu.image_assets (teacher_id, id),
    CHECK ((picture_kind IS NULL AND picture_value IS NULL AND image_id IS NULL)
        OR (picture_kind IS NOT NULL AND picture_kind = 'UPLOAD' AND image_id IS NOT NULL AND picture_value IS NOT NULL)
        OR (picture_kind IS NOT NULL AND picture_kind IN ('EMOJI','ANIMAL','PLACEHOLDER') AND image_id IS NULL AND picture_value IS NOT NULL))
);

CREATE TABLE meyu.migration_runs (
    target_teacher_id uuid NOT NULL REFERENCES meyu.teachers (id),
    id uuid NOT NULL,
    source_sha256 varchar(64) NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
    status varchar(12) NOT NULL CHECK (status IN ('STAGING','COMMITTED','FAILED')),
    counts_jsonb jsonb NOT NULL DEFAULT '{}',
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    error_code varchar(80),
    PRIMARY KEY (target_teacher_id, id),
    UNIQUE (target_teacher_id)
);
CREATE TABLE meyu.legacy_id_mappings (
    teacher_id uuid NOT NULL,
    run_id uuid NOT NULL,
    legacy_image_id uuid NOT NULL,
    image_id uuid NOT NULL,
    PRIMARY KEY (teacher_id, legacy_image_id),
    FOREIGN KEY (teacher_id, run_id) REFERENCES meyu.migration_runs (target_teacher_id, id),
    FOREIGN KEY (teacher_id, image_id) REFERENCES meyu.image_assets (teacher_id, id)
);
CREATE TABLE meyu.storage_operations (
    teacher_id uuid NOT NULL,
    id uuid NOT NULL,
    run_id uuid NOT NULL,
    idempotency_key varchar(100) NOT NULL,
    object_key text NOT NULL,
    asset_id uuid NOT NULL CHECK (object_key = 'teachers/' || teacher_id || '/images/' || asset_id || '.png'
        OR object_key = 'system/logos/' || asset_id || '.png'),
    sha256 varchar(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    bytes bigint NOT NULL CHECK (bytes > 0),
    state varchar(12) NOT NULL CHECK (state IN ('STAGED','VERIFIED','FAILED')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    next_retry_at timestamptz,
    PRIMARY KEY (teacher_id, id),
    UNIQUE (teacher_id, idempotency_key),
    FOREIGN KEY (teacher_id, run_id) REFERENCES meyu.migration_runs (target_teacher_id, id)
);
CREATE INDEX storage_operations_owner_state ON meyu.storage_operations (teacher_id, state, next_retry_at);
CREATE TABLE meyu.audit_logs (
    id uuid PRIMARY KEY,
    actor_role varchar(12) NOT NULL CHECK (actor_role IN ('ADMIN','TEACHER','SYSTEM')),
    actor_id uuid,
    target_teacher_id uuid REFERENCES meyu.teachers (id),
    action varchar(80) NOT NULL,
    target_type varchar(80) NOT NULL,
    target_id uuid,
    outcome varchar(30) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object')
);
CREATE INDEX audit_owner_time ON meyu.audit_logs (target_teacher_id, created_at DESC);
