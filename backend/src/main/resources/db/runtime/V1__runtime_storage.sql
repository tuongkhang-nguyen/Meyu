-- The web runtime keeps its documents and the image catalogue here. Only the server connects to these tables.
REVOKE ALL ON SCHEMA meyu_runtime FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON SCHEMA meyu_runtime FROM %I', api_role);
        END IF;
    END LOOP;
END $$;

-- version is an optimistic lock over all files: a server that missed a change cannot overwrite it.
CREATE TABLE meyu_runtime.state (
    id smallint PRIMARY KEY CHECK (id = 1),
    version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
    -- The commit that last served production from these tables. A pre-deploy ZIP made by another commit is newer.
    production_commit varchar(40) CHECK (production_commit ~ '^[0-9a-f]{40}$')
);
INSERT INTO meyu_runtime.state (id) VALUES (1);

CREATE TABLE meyu_runtime.objects (
    sha256 varchar(64) PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    bytes bigint NOT NULL CHECK (bytes > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE meyu_runtime.files (
    path varchar(200) PRIMARY KEY,
    sha256 varchar(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    bytes bigint NOT NULL CHECK (bytes > 0),
    modified_at timestamptz NOT NULL,
    content bytea,
    CHECK ((path LIKE '%.json') = (content IS NOT NULL)),
    CHECK (content IS NULL OR octet_length(content) = bytes)
);

ALTER TABLE meyu_runtime.state ENABLE ROW LEVEL SECURITY;
ALTER TABLE meyu_runtime.objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE meyu_runtime.files ENABLE ROW LEVEL SECURITY;
