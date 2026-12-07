-- =====================================================
-- BANKING HOL PACK - LAB CONTENT IN SNOWFLAKE, SEARCHABLE
--
-- The Lab Companion's modules, steps, prompts, answer keys and clips, loaded from the lab
-- Git repository into BANKING_HOL.CONTENT, so the app shows new content without a redeploy
-- and attendees and facilitators can search all of it in plain English.
--
--   Git (READMEs, checks, pathways, use cases -> content/lab-content.json; clips in media/clips/)
--     -> CONTENT.LOAD_CONTENT()   MERGE into MODULES, STEPS, CATCHUPS, CHECKS, DOCUMENTS; COPY FILES into MEDIA_STAGE
--     -> AI_COMPLETE              describes each new or changed clip or image from the file itself
--     -> CONTENT.SEARCH_CHUNKS    steps, module overviews, clip descriptions, use cases, answer keys
--     -> CONTENT.LAB_CONTENT_SEARCH (Cortex Search)
--
-- Git stays the master copy: edit a README, run sync-content, push, then the facilitator page's
-- Reload lab content button (task LAB.LOAD_LAB_DATA_CONTENT) or the 5am REFRESH_LAB_CONTENT_TASK.
-- Run by the PROVISION_CONTENT task (LOAD_LAB_DATA('CONTENT_PROVISION')), or by hand as HOL_ADMIN.
-- Safe to re-run. Set SETUP_CONFIG CONTENT_SEARCH = FALSE to skip the search service, and
-- CONTENT_MEDIA_MODEL to change the model that describes clips (default gemini-3.8-flash).
-- =====================================================

USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;

CREATE SCHEMA IF NOT EXISTS BANKING_HOL.CONTENT
    COMMENT = 'Lab Companion content loaded from the lab repo: modules, steps, clips and their search index';

CREATE FILE FORMAT IF NOT EXISTS BANKING_HOL.CONTENT.JSON_DOC
    TYPE = JSON
    COMMENT = 'Read one whole JSON document as one row (content/lab-content.json)';

-- server-side encryption, so the app can hand the browser presigned URLs for the clips
CREATE STAGE IF NOT EXISTS BANKING_HOL.CONTENT.MEDIA_STAGE
    DIRECTORY = (ENABLE = TRUE)
    ENCRYPTION = (TYPE = 'SNOWFLAKE_SSE')
    COMMENT = 'Lab clips and images, copied from lab-companion/public/media in the lab repo';

-- One row per module. CONTENT is the module exactly as the app renders it (lib/content.ts Module).
-- The Lab Companion bundles no content: these tables are what it shows.
CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.MODULES (
    CODE          VARCHAR NOT NULL,
    SORT_ORDER    NUMBER,
    KIND          VARCHAR,
    PERSONA       VARCHAR,
    TITLE         VARCHAR,
    MINUTES       NUMBER,
    OPTIONAL      VARCHAR,
    PREREQUISITES VARCHAR,
    QUESTION      VARCHAR,
    BUILD         ARRAY,
    CHECK_TEXT    VARCHAR,
    NOTE          VARCHAR,
    SQL_PATH      VARCHAR,
    SQL_TEXT      VARCHAR,
    CONTENT       VARIANT,
    CONTENT_HASH  VARCHAR,
    LOADED_AT     TIMESTAMP_LTZ
) CHANGE_TRACKING = TRUE
  COMMENT = 'Lab modules (core and vignettes), one row each, from content/lab-content.json';

CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.STEPS (
    MODULE_CODE   VARCHAR NOT NULL,
    STEP_NO       NUMBER NOT NULL,
    TITLE         VARCHAR,
    WHERE_TEXT    VARCHAR,
    BODY          VARCHAR,
    PROMPT        VARCHAR,
    SQL_TEXT      VARCHAR,
    EXPECT        VARCHAR,
    CHECK_ID      VARCHAR,
    PASTE_INTO    VARCHAR,
    MEDIA_FILE    VARCHAR,
    MEDIA_CAPTION VARCHAR,
    CONTENT_HASH  VARCHAR,
    LOADED_AT     TIMESTAMP_LTZ
) CHANGE_TRACKING = TRUE
  COMMENT = 'Lab steps, one row per numbered step of a module';

CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.CATCHUPS (
    NAME          VARCHAR NOT NULL,
    SQL_PATH      VARCHAR,
    SQL_TEXT      VARCHAR,
    CONTENT_HASH  VARCHAR,
    LOADED_AT     TIMESTAMP_LTZ
) CHANGE_TRACKING = TRUE
  COMMENT = 'Fast-forward catch-up scripts (setup/catchup)';

-- One row per file on MEDIA_STAGE. DESCRIPTION is written by AI_COMPLETE from the clip itself;
-- DESCRIBED_MD5 records which version of the file it describes, so only changed files are redone.
CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.MEDIA (
    FILE_NAME      VARCHAR NOT NULL,
    KIND           VARCHAR,
    MD5            VARCHAR,
    SIZE_BYTES     NUMBER,
    MODULE_CODE    VARCHAR,
    STEP_NO        NUMBER,
    STEP_TITLE     VARCHAR,
    CAPTION        VARCHAR,
    DESCRIPTION    VARCHAR,
    DESCRIBED_MD5  VARCHAR,
    DESCRIBE_MODEL VARCHAR,
    DESCRIBED_AT   TIMESTAMP_LTZ,
    LOADED_AT      TIMESTAMP_LTZ
) CHANGE_TRACKING = TRUE
  COMMENT = 'Lab clips and images on MEDIA_STAGE, with the step that uses them and an AI description';

-- Check my work and the prerequisite checks: read-only SQL the app runs as HOL_ADMIN (lib/checks.ts in Git)
CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.CHECKS (
    MODULE_CODE   VARCHAR NOT NULL,
    KIND          VARCHAR NOT NULL,   -- check | prereq
    SORT_ORDER    NUMBER,
    CHECK_ID      VARCHAR NOT NULL,
    LABEL         VARCHAR,
    SQL_TEXT      VARCHAR,
    HINT          VARCHAR,
    AS_CALLER     BOOLEAN,
    BY_USER       BOOLEAN,
    LOADED_AT     TIMESTAMP_LTZ
) COMMENT = 'Lab Companion checks, one row per check, from content/lab-content.json';

-- The rest of the app's content as JSON documents: pathways, architecture, use cases
CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.DOCUMENTS (
    DOC_KEY       VARCHAR NOT NULL,
    DOC           VARIANT,
    CONTENT_HASH  VARCHAR,
    LOADED_AT     TIMESTAMP_LTZ
) COMMENT = 'Lab Companion content documents (pathways, architecture, useCases), from content/lab-content.json';

-- -----------------------------------------------------
-- LOAD_CONTENT: refresh the tables and clips from the repo (or any stage holding the same
-- layout, for testing: SOURCE => '@MY_STAGE/'). Unchanged rows are left alone, so the
-- search index only re-embeds what changed.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.CONTENT.LOAD_CONTENT(
    SOURCE VARCHAR DEFAULT '@BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/',
    DESCRIBE_MEDIA BOOLEAN DEFAULT TRUE)
RETURNS VARCHAR
LANGUAGE SQL
COMMENT = 'Load Lab Companion content and clips from the lab repo into BANKING_HOL.CONTENT, describe new clips with AI_COMPLETE, refresh the search index'
EXECUTE AS CALLER
AS
$$
DECLARE
    src         VARCHAR DEFAULT COALESCE(SOURCE, '@BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/');
    model       VARCHAR;
    n_modules   INTEGER;
    n_steps     INTEGER;
    n_media     INTEGER;
    n_described INTEGER DEFAULT 0;
    note        VARCHAR DEFAULT '';
    t0          TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
BEGIN
    -- the path is spliced into SQL: a stage path only
    IF (NOT REGEXP_LIKE(src, '^@[A-Za-z0-9_.$/"-]+/$')) THEN
        RETURN 'SOURCE must be a stage path ending in /, e.g. @BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/';
    END IF;

    CREATE OR REPLACE TEMPORARY TABLE BANKING_HOL.CONTENT.CONTENT_DOC_TMP (DOC VARIANT);
    -- content/lab-content.json; repos published before it have lab-companion/lib/content.generated.json.
    -- A missing file reads as no rows (not an error), so check what arrived before changing anything.
    EXECUTE IMMEDIATE 'INSERT INTO BANKING_HOL.CONTENT.CONTENT_DOC_TMP SELECT $1 FROM ' || src
        || 'content/lab-content.json (FILE_FORMAT => ''BANKING_HOL.CONTENT.JSON_DOC'')';
    IF (NOT EXISTS (SELECT 1 FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP WHERE ARRAY_SIZE(DOC:modules) > 0)) THEN
        DELETE FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP;
        EXECUTE IMMEDIATE 'INSERT INTO BANKING_HOL.CONTENT.CONTENT_DOC_TMP SELECT $1 FROM ' || src
            || 'lab-companion/lib/content.generated.json (FILE_FORMAT => ''BANKING_HOL.CONTENT.JSON_DOC'')';
    END IF;
    IF (NOT EXISTS (SELECT 1 FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP WHERE ARRAY_SIZE(DOC:modules) > 0)) THEN
        RETURN 'No lab content found under ' || src || ' (content/lab-content.json): nothing changed. Fetch the repo and try again.';
    END IF;

    -- modules
    MERGE INTO BANKING_HOL.CONTENT.MODULES t
    USING (
        SELECT m.value:code::VARCHAR AS CODE, m.index AS SORT_ORDER, m.value AS CONTENT,
               SHA2(TO_JSON(m.value)) AS H
          FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP d, LATERAL FLATTEN(d.DOC:modules) m
    ) s ON t.CODE = s.CODE
    WHEN MATCHED AND (t.CONTENT_HASH <> s.H OR t.SORT_ORDER <> s.SORT_ORDER) THEN UPDATE SET
        SORT_ORDER = s.SORT_ORDER, KIND = s.CONTENT:kind, PERSONA = s.CONTENT:persona, TITLE = s.CONTENT:title,
        MINUTES = s.CONTENT:minutes, OPTIONAL = s.CONTENT:optional, PREREQUISITES = s.CONTENT:prerequisites,
        QUESTION = s.CONTENT:question, BUILD = s.CONTENT:build, CHECK_TEXT = s.CONTENT:check, NOTE = s.CONTENT:note,
        SQL_PATH = s.CONTENT:sqlPath, SQL_TEXT = s.CONTENT:sql, CONTENT = s.CONTENT, CONTENT_HASH = s.H,
        LOADED_AT = CURRENT_TIMESTAMP()
    WHEN NOT MATCHED THEN INSERT
        (CODE, SORT_ORDER, KIND, PERSONA, TITLE, MINUTES, OPTIONAL, PREREQUISITES, QUESTION, BUILD, CHECK_TEXT,
         NOTE, SQL_PATH, SQL_TEXT, CONTENT, CONTENT_HASH, LOADED_AT)
    VALUES (s.CODE, s.SORT_ORDER, s.CONTENT:kind, s.CONTENT:persona, s.CONTENT:title, s.CONTENT:minutes,
         s.CONTENT:optional, s.CONTENT:prerequisites, s.CONTENT:question, s.CONTENT:build, s.CONTENT:check,
         s.CONTENT:note, s.CONTENT:sqlPath, s.CONTENT:sql, s.CONTENT, s.H, CURRENT_TIMESTAMP());
    DELETE FROM BANKING_HOL.CONTENT.MODULES WHERE CODE NOT IN (
        SELECT m.value:code::VARCHAR FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP d, LATERAL FLATTEN(d.DOC:modules) m);

    -- steps, numbered from 1 as the app shows them
    CREATE OR REPLACE TEMPORARY TABLE BANKING_HOL.CONTENT.STEPS_TMP AS
    SELECT m.value:code::VARCHAR AS MODULE_CODE, st.index + 1 AS STEP_NO, st.value AS S, SHA2(TO_JSON(st.value)) AS H
      FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP d, LATERAL FLATTEN(d.DOC:modules) m, LATERAL FLATTEN(m.value:steps) st;
    MERGE INTO BANKING_HOL.CONTENT.STEPS t
    USING BANKING_HOL.CONTENT.STEPS_TMP s ON t.MODULE_CODE = s.MODULE_CODE AND t.STEP_NO = s.STEP_NO
    WHEN MATCHED AND t.CONTENT_HASH <> s.H THEN UPDATE SET
        TITLE = s.S:title, WHERE_TEXT = s.S:where, BODY = s.S:body, PROMPT = s.S:prompt, SQL_TEXT = s.S:sql,
        EXPECT = s.S:expect, CHECK_ID = s.S:checkId, PASTE_INTO = s.S:pasteInto, MEDIA_FILE = s.S:media,
        MEDIA_CAPTION = s.S:mediaCaption, CONTENT_HASH = s.H, LOADED_AT = CURRENT_TIMESTAMP()
    WHEN NOT MATCHED THEN INSERT
        (MODULE_CODE, STEP_NO, TITLE, WHERE_TEXT, BODY, PROMPT, SQL_TEXT, EXPECT, CHECK_ID, PASTE_INTO,
         MEDIA_FILE, MEDIA_CAPTION, CONTENT_HASH, LOADED_AT)
    VALUES (s.MODULE_CODE, s.STEP_NO, s.S:title, s.S:where, s.S:body, s.S:prompt, s.S:sql, s.S:expect,
         s.S:checkId, s.S:pasteInto, s.S:media, s.S:mediaCaption, s.H, CURRENT_TIMESTAMP());
    DELETE FROM BANKING_HOL.CONTENT.STEPS t WHERE NOT EXISTS (
        SELECT 1 FROM BANKING_HOL.CONTENT.STEPS_TMP s WHERE s.MODULE_CODE = t.MODULE_CODE AND s.STEP_NO = t.STEP_NO);

    -- Fast-forward scripts
    MERGE INTO BANKING_HOL.CONTENT.CATCHUPS t
    USING (
        SELECT c.value:name::VARCHAR AS NAME, c.value:sqlPath::VARCHAR AS SQL_PATH, c.value:sql::VARCHAR AS SQL_TEXT,
               SHA2(TO_JSON(c.value)) AS H
          FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP d, LATERAL FLATTEN(d.DOC:catchups) c
    ) s ON t.NAME = s.NAME
    WHEN MATCHED AND t.CONTENT_HASH <> s.H THEN UPDATE SET
        SQL_PATH = s.SQL_PATH, SQL_TEXT = s.SQL_TEXT, CONTENT_HASH = s.H, LOADED_AT = CURRENT_TIMESTAMP()
    WHEN NOT MATCHED THEN INSERT (NAME, SQL_PATH, SQL_TEXT, CONTENT_HASH, LOADED_AT)
        VALUES (s.NAME, s.SQL_PATH, s.SQL_TEXT, s.H, CURRENT_TIMESTAMP());
    DELETE FROM BANKING_HOL.CONTENT.CATCHUPS WHERE NAME NOT IN (
        SELECT c.value:name::VARCHAR FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP d, LATERAL FLATTEN(d.DOC:catchups) c);

    -- checks: the app runs these as HOL_ADMIN, so only one read-only statement each (quoted text aside).
    -- Older content files have no checks: then the table is left as it was.
    IF (EXISTS (SELECT 1 FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP WHERE DOC:checks IS NOT NULL)) THEN
        CREATE OR REPLACE TEMPORARY TABLE BANKING_HOL.CONTENT.CHECKS_TMP AS
        WITH c AS (
            SELECT k.key AS MODULE_CODE, 'check' AS KIND, c.index AS SORT_ORDER, c.value AS V
              FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP d, LATERAL FLATTEN(d.DOC:checks) k, LATERAL FLATTEN(k.value) c
            UNION ALL
            SELECT k.key, 'prereq', c.index, c.value
              FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP d, LATERAL FLATTEN(d.DOC:prereqs) k, LATERAL FLATTEN(k.value) c
        )
        SELECT MODULE_CODE, KIND, SORT_ORDER, V:id::VARCHAR AS CHECK_ID, V:label::VARCHAR AS LABEL,
               V:sql::VARCHAR AS SQL_TEXT, V:hint::VARCHAR AS HINT,
               COALESCE(V:asCaller::BOOLEAN, FALSE) AS AS_CALLER, COALESCE(V:byUser::BOOLEAN, FALSE) AS BY_USER,
               REGEXP_REPLACE(V:sql::VARCHAR, '''([^'']|'''')*''', '''''') AS BARE
          FROM c;
        DELETE FROM BANKING_HOL.CONTENT.CHECKS;
        INSERT INTO BANKING_HOL.CONTENT.CHECKS
            (MODULE_CODE, KIND, SORT_ORDER, CHECK_ID, LABEL, SQL_TEXT, HINT, AS_CALLER, BY_USER, LOADED_AT)
        SELECT MODULE_CODE, KIND, SORT_ORDER, CHECK_ID, LABEL, SQL_TEXT, HINT, AS_CALLER, BY_USER, CURRENT_TIMESTAMP()
          FROM BANKING_HOL.CONTENT.CHECKS_TMP
         WHERE REGEXP_LIKE(BARE, '\\s*(SELECT|WITH|SHOW|DESCRIBE|DESC)\\b.*', 'is')
           AND NOT REGEXP_LIKE(BARE, '.*;\\s*\\S.*', 's');
        LET inserted INTEGER := SQLROWCOUNT;
        LET rejected INTEGER := (SELECT COUNT(*) FROM BANKING_HOL.CONTENT.CHECKS_TMP) - inserted;
        IF (rejected > 0) THEN
            note := note || ' ' || rejected || ' check(s) rejected: not one read-only statement.';
        END IF;
    END IF;

    -- pathways, architecture, use cases and Fast-forward details
    MERGE INTO BANKING_HOL.CONTENT.DOCUMENTS t
    USING (
        SELECT DOC_KEY, DOC, SHA2(TO_JSON(DOC)) AS H FROM (
            SELECT 'pathways' AS DOC_KEY, DOC:pathways AS DOC FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP
            UNION ALL SELECT 'architecture', DOC:architecture FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP
            UNION ALL SELECT 'useCases', DOC:useCases FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP
            UNION ALL SELECT 'catchups', DOC:catchups FROM BANKING_HOL.CONTENT.CONTENT_DOC_TMP)
         WHERE DOC IS NOT NULL
    ) s ON t.DOC_KEY = s.DOC_KEY
    WHEN MATCHED AND t.CONTENT_HASH <> s.H THEN UPDATE SET DOC = s.DOC, CONTENT_HASH = s.H, LOADED_AT = CURRENT_TIMESTAMP()
    WHEN NOT MATCHED THEN INSERT (DOC_KEY, DOC, CONTENT_HASH, LOADED_AT) VALUES (s.DOC_KEY, s.DOC, s.H, CURRENT_TIMESTAMP());

    -- clips and images: media/clips, and lab-companion/public/media in repos published before it
    BEGIN
        EXECUTE IMMEDIATE 'COPY FILES INTO @BANKING_HOL.CONTENT.MEDIA_STAGE FROM ' || src
            || 'media/clips/ PATTERN = ''.*[.](mp4|png|jpg|jpeg|webp|gif|html)''';
    EXCEPTION
        WHEN OTHER THEN NULL;
    END;
    BEGIN
        EXECUTE IMMEDIATE 'COPY FILES INTO @BANKING_HOL.CONTENT.MEDIA_STAGE FROM ' || src
            || 'lab-companion/public/media/ PATTERN = ''.*[.](mp4|png|jpg|jpeg|webp|gif|html)''';
    EXCEPTION
        WHEN OTHER THEN NULL;
    END;
    ALTER STAGE BANKING_HOL.CONTENT.MEDIA_STAGE REFRESH;
    MERGE INTO BANKING_HOL.CONTENT.MEDIA t
    USING (
        SELECT f.RELATIVE_PATH AS FILE_NAME, f.MD5, f.SIZE AS SIZE_BYTES,
               CASE WHEN f.RELATIVE_PATH ILIKE '%.mp4' THEN 'clip' WHEN f.RELATIVE_PATH ILIKE '%.html' THEN 'page' ELSE 'image' END AS KIND,
               s.MODULE_CODE, s.STEP_NO, s.TITLE AS STEP_TITLE, s.MEDIA_CAPTION AS CAPTION
          FROM DIRECTORY(@BANKING_HOL.CONTENT.MEDIA_STAGE) f
          LEFT JOIN (SELECT * FROM BANKING_HOL.CONTENT.STEPS WHERE MEDIA_FILE IS NOT NULL
                     QUALIFY ROW_NUMBER() OVER (PARTITION BY MEDIA_FILE ORDER BY MODULE_CODE, STEP_NO) = 1) s
            ON s.MEDIA_FILE = f.RELATIVE_PATH
    ) s ON t.FILE_NAME = s.FILE_NAME
    WHEN MATCHED THEN UPDATE SET
        KIND = s.KIND, MD5 = s.MD5, SIZE_BYTES = s.SIZE_BYTES, MODULE_CODE = s.MODULE_CODE, STEP_NO = s.STEP_NO,
        STEP_TITLE = s.STEP_TITLE, CAPTION = s.CAPTION, LOADED_AT = CURRENT_TIMESTAMP()
    WHEN NOT MATCHED THEN INSERT (FILE_NAME, KIND, MD5, SIZE_BYTES, MODULE_CODE, STEP_NO, STEP_TITLE, CAPTION, LOADED_AT)
        VALUES (s.FILE_NAME, s.KIND, s.MD5, s.SIZE_BYTES, s.MODULE_CODE, s.STEP_NO, s.STEP_TITLE, s.CAPTION, CURRENT_TIMESTAMP());

    -- describe new or changed clips from the video itself, so they're searchable by what they show
    IF (DESCRIBE_MEDIA) THEN
        SELECT COALESCE(MAX(VALUE), 'gemini-3.8-flash') INTO :model
          FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CONTENT_MEDIA_MODEL';
        BEGIN
            UPDATE BANKING_HOL.CONTENT.MEDIA
               SET DESCRIPTION = AI_COMPLETE(:model,
                       'This is a short screen recording or image from Snowflake Snowsight, used in a hands-on lab step'
                       || IFF(MODULE_CODE IS NULL, '', ' (' || MODULE_CODE || ': ' || STEP_TITLE || ')')
                       || '. In 2 to 4 plain sentences say what the user clicks or types, in order, and what is on '
                       || 'screen at the end. Name buttons, tabs, menus and objects exactly as shown. UK spelling. No preamble.',
                       TO_FILE('@BANKING_HOL.CONTENT.MEDIA_STAGE', FILE_NAME)),
                   DESCRIBED_MD5 = MD5, DESCRIBE_MODEL = :model, DESCRIBED_AT = CURRENT_TIMESTAMP()
             WHERE DESCRIBED_MD5 IS DISTINCT FROM MD5 AND KIND <> 'page';   -- HTML diagrams are searchable by their step and caption
            n_described := SQLROWCOUNT;
        EXCEPTION
            WHEN OTHER THEN
                -- e.g. the model isn't available in this region: clips stay searchable by step and caption
                note := ' Clip descriptions skipped: ' || LEFT(SQLERRM, 200);
        END;
    END IF;

    SELECT COUNT(*) INTO :n_modules FROM BANKING_HOL.CONTENT.MODULES;
    SELECT COUNT(*) INTO :n_steps FROM BANKING_HOL.CONTENT.STEPS;
    SELECT COUNT(*) INTO :n_media FROM BANKING_HOL.CONTENT.MEDIA;

    BEGIN
        ALTER CORTEX SEARCH SERVICE IF EXISTS BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH REFRESH;
    EXCEPTION
        WHEN OTHER THEN note := note || ' Search refresh skipped: ' || LEFT(SQLERRM, 200);
    END;

    RETURN 'Loaded ' || n_modules || ' modules, ' || n_steps || ' steps and ' || n_media || ' clips ('
        || n_described || ' newly described) in ' || DATEDIFF('second', t0, CURRENT_TIMESTAMP()) || ' s.' || note;
END;
$$;

-- -----------------------------------------------------
-- READ_MEDIA: a clip or image's bytes, base64, so the Lab Companion streams it from its own URL
-- (the deployed app's pages won't load video from presigned S3 links). Names are checked; the
-- stage is fixed, so no other path can be read.
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION BANKING_HOL.CONTENT.READ_MEDIA(FILE_NAME VARCHAR)
RETURNS VARCHAR
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'read'
COMMENT = 'Lab Companion: base64 of one file on CONTENT.MEDIA_STAGE (clips are under 1 MB)'
AS
$$
import base64, re
from snowflake.snowpark.files import SnowflakeFile

NAME = re.compile(r"^[A-Za-z0-9_.-]+\.(mp4|png|jpe?g|webp|gif|html)$")

def read(file_name):
    if not file_name or not NAME.match(file_name) or ".." in file_name:
        return None
    with SnowflakeFile.open("@BANKING_HOL.CONTENT.MEDIA_STAGE/" + file_name, "rb", require_scoped_url=False) as f:
        return base64.b64encode(f.read()).decode("ascii")
$$;

-- -----------------------------------------------------
-- What the search index holds: one row per thing worth finding. AUDIENCE = 'facilitator'
-- marks answer keys and catch-up scripts, which the app shows to facilitators only.
-- -----------------------------------------------------
CREATE OR REPLACE VIEW BANKING_HOL.CONTENT.SEARCH_CHUNKS
    COMMENT = 'Lab content as search chunks: module overviews, steps, clip descriptions, use cases, answer keys and catch-ups'
AS
WITH use_cases AS (
    SELECT u.value:id::VARCHAR AS ID, u.value:title::VARCHAR AS TITLE, u.value AS V
      FROM BANKING_HOL.CONTENT.DOCUMENTS d, LATERAL FLATTEN(d.DOC) u
     WHERE d.DOC_KEY = 'useCases'
),
-- which use cases and pathways each module is part of (filter attributes on every row about that module)
use_case_modules AS (
    SELECT uc.ID, LISTAGG(s.value:code::VARCHAR || ' (' || s.value:why::VARCHAR || ')', '; ') WITHIN GROUP (ORDER BY s.index) AS MODULES
      FROM use_cases uc, LATERAL FLATTEN(uc.V:steps) s
     GROUP BY 1
),
module_use_cases AS (
    SELECT s.value:code::VARCHAR AS CODE, ARRAY_AGG(DISTINCT uc.ID) AS IDS
      FROM use_cases uc, LATERAL FLATTEN(uc.V:steps) s
     GROUP BY 1
),
module_pathways AS (
    SELECT m.value::VARCHAR AS CODE, ARRAY_AGG(DISTINCT p.key) AS NAMES
      FROM BANKING_HOL.CONTENT.DOCUMENTS d, LATERAL FLATTEN(d.DOC) p, LATERAL FLATTEN(p.value:modules) m
     WHERE d.DOC_KEY = 'pathways'
     GROUP BY 1
),
modules AS (
    SELECT m.*, COALESCE(mp.NAMES, ARRAY_CONSTRUCT()) AS PATHWAYS, COALESCE(mu.IDS, ARRAY_CONSTRUCT()) AS USE_CASES
      FROM BANKING_HOL.CONTENT.MODULES m
      LEFT JOIN module_pathways mp ON mp.CODE = m.CODE
      LEFT JOIN module_use_cases mu ON mu.CODE = m.CODE
)
SELECT 'module:' || CODE AS CHUNK_ID, 'module' AS SOURCE_TYPE, 'attendee' AS AUDIENCE,
       CODE AS MODULE_CODE, TITLE AS MODULE_TITLE, QUESTION AS MODULE_DESCRIPTION, PERSONA, PATHWAYS, USE_CASES,
       NULL::NUMBER AS STEP_NO, CODE || ': ' || TITLE AS TITLE, NULL::VARCHAR AS MEDIA_FILE,
       CODE || ': ' || TITLE || CHR(10) || COALESCE(QUESTION, '') || CHR(10)
           || 'Persona: ' || COALESCE(PERSONA, '') || CHR(10)
           || 'What you build: ' || COALESCE(ARRAY_TO_STRING(BUILD, '; '), '') || CHR(10)
           || 'Prerequisites: ' || COALESCE(PREREQUISITES, '') || CHR(10)
           || COALESCE(CHECK_TEXT, '') || CHR(10) || COALESCE(NOTE, '') AS TEXT
  FROM modules
UNION ALL
SELECT 'step:' || s.MODULE_CODE || ':' || s.STEP_NO, 'step', 'attendee',
       s.MODULE_CODE, m.TITLE, m.QUESTION, m.PERSONA, m.PATHWAYS, m.USE_CASES, s.STEP_NO, s.TITLE, s.MEDIA_FILE,
       s.MODULE_CODE || ' step ' || s.STEP_NO || ': ' || s.TITLE || CHR(10)
           || IFF(COALESCE(s.WHERE_TEXT, '') = '', '', 'Where: ' || s.WHERE_TEXT || CHR(10))
           || COALESCE(s.BODY, '') || CHR(10)
           || IFF(COALESCE(s.PROMPT, '') = '', '', 'Prompt: ' || s.PROMPT || CHR(10))
           || IFF(COALESCE(s.SQL_TEXT, '') = '', '', 'SQL: ' || s.SQL_TEXT || CHR(10))
           || IFF(COALESCE(s.EXPECT, '') = '', '', 'Expect: ' || s.EXPECT)
  FROM BANKING_HOL.CONTENT.STEPS s
  JOIN modules m ON m.CODE = s.MODULE_CODE
UNION ALL
SELECT 'media:' || md.FILE_NAME, md.KIND, 'attendee',
       md.MODULE_CODE, m.TITLE, m.QUESTION, m.PERSONA, COALESCE(m.PATHWAYS, ARRAY_CONSTRUCT()), COALESCE(m.USE_CASES, ARRAY_CONSTRUCT()),
       md.STEP_NO, COALESCE(md.STEP_TITLE, md.FILE_NAME), md.FILE_NAME,
       IFF(md.KIND = 'clip', 'Clip', 'Image')
           || IFF(md.MODULE_CODE IS NULL, '', ' for ' || md.MODULE_CODE || ' step ' || md.STEP_NO || ': ' || md.STEP_TITLE)
           || CHR(10) || COALESCE(md.CAPTION, '') || CHR(10) || COALESCE(md.DESCRIPTION, '')
  FROM BANKING_HOL.CONTENT.MEDIA md
  LEFT JOIN modules m ON m.CODE = md.MODULE_CODE
UNION ALL
-- each use case: the business question, the outcome, who it's for and the modules that build it, in order
SELECT 'usecase:' || uc.ID, 'use_case', 'attendee',
       NULL, NULL, uc.V:question::VARCHAR, ARRAY_TO_STRING(uc.V:roles, ', '), ARRAY_CONSTRUCT(), ARRAY_CONSTRUCT(uc.ID),
       NULL, uc.TITLE, NULL,
       'Use case: ' || uc.TITLE || CHR(10) || COALESCE(uc.V:business::VARCHAR, '') || CHR(10)
           || COALESCE(uc.V:question::VARCHAR, '') || CHR(10)
           || 'Outcome: ' || COALESCE(uc.V:outcome::VARCHAR, '') || CHR(10)
           || 'For: ' || COALESCE(ARRAY_TO_STRING(uc.V:roles, ', '), '') || CHR(10)
           || 'Modules: ' || COALESCE(um.MODULES, '')
  FROM use_cases uc
  LEFT JOIN use_case_modules um ON um.ID = uc.ID
UNION ALL
SELECT 'sql:' || CODE || ':' || c.index, 'answer_key', 'facilitator',
       CODE, TITLE, QUESTION, PERSONA, PATHWAYS, USE_CASES, NULL, CODE || ' answer key (' || SQL_PATH || ')', NULL, c.value::VARCHAR
  FROM modules,
       LATERAL FLATTEN(SNOWFLAKE.CORTEX.SPLIT_TEXT_RECURSIVE_CHARACTER(SQL_TEXT, 'none', 1500, 200)) c
 WHERE COALESCE(SQL_TEXT, '') <> ''
UNION ALL
SELECT 'catchup:' || NAME || ':' || c.index, 'catchup', 'facilitator',
       NULL, NULL, NULL, NULL, ARRAY_CONSTRUCT(), ARRAY_CONSTRUCT(), NULL, 'Fast-forward script ' || NAME || ' (' || SQL_PATH || ')', NULL, c.value::VARCHAR
  FROM BANKING_HOL.CONTENT.CATCHUPS,
       LATERAL FLATTEN(SNOWFLAKE.CORTEX.SPLIT_TEXT_RECURSIVE_CHARACTER(SQL_TEXT, 'none', 1500, 200)) c
 WHERE COALESCE(SQL_TEXT, '') <> '';

-- First load: content, clips and their descriptions (about 2 minutes, most of it describing clips)
CALL BANKING_HOL.CONTENT.LOAD_CONTENT();

-- The search service. Fail-soft: without Cortex Search the app searches the same view by keyword.
EXECUTE IMMEDIATE $$
DECLARE
    enabled BOOLEAN;
BEGIN
    SELECT COALESCE(MAX(TRY_TO_BOOLEAN(VALUE)), TRUE) INTO :enabled
      FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CONTENT_SEARCH';
    IF (NOT enabled) THEN
        RETURN 'Content search switched off (CONTENT_SEARCH = FALSE)';
    END IF;
    CREATE OR REPLACE CORTEX SEARCH SERVICE BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH
        ON TEXT
        ATTRIBUTES SOURCE_TYPE, AUDIENCE, MODULE_CODE, PERSONA, PATHWAYS, USE_CASES
        WAREHOUSE = BANKING_WH
        TARGET_LAG = '1 day'
        COMMENT = 'Lab Companion search: steps, module overviews, clip descriptions, use cases, answer keys (AUDIENCE facilitator). Filter by module, pathway (persona) or use case'
        AS SELECT CHUNK_ID, SOURCE_TYPE, AUDIENCE, MODULE_CODE, MODULE_TITLE, MODULE_DESCRIPTION, PERSONA, PATHWAYS, USE_CASES,
                  STEP_NO::VARCHAR AS STEP_NO, TITLE, MEDIA_FILE, TEXT
             FROM BANKING_HOL.CONTENT.SEARCH_CHUNKS;
    GRANT USAGE ON CORTEX SEARCH SERVICE BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH TO ROLE HOL_PARTICIPANT;
    -- hackathon mentors (setup/18b ASK_MENTOR) run the lab guide search as HOL_LAB_OPS; a rebuild drops the grant
    BEGIN
        GRANT USAGE ON SCHEMA BANKING_HOL.CONTENT TO ROLE HOL_LAB_OPS;
        GRANT USAGE ON CORTEX SEARCH SERVICE BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH TO ROLE HOL_LAB_OPS;
    EXCEPTION
        WHEN OTHER THEN NULL;   -- no HOL_LAB_OPS yet (setup/17 not run)
    END;
    RETURN 'Content search service created';
EXCEPTION
    WHEN OTHER THEN
        RETURN 'Content search service not created (keyword search only): ' || SQLERRM;
END;
$$;

-- Attendees read the content (APP2 explores it, the app may query as the viewer); only HOL_ADMIN writes
GRANT USAGE ON SCHEMA BANKING_HOL.CONTENT TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON ALL TABLES IN SCHEMA BANKING_HOL.CONTENT TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON ALL VIEWS IN SCHEMA BANKING_HOL.CONTENT TO ROLE HOL_PARTICIPANT;
GRANT READ ON STAGE BANKING_HOL.CONTENT.MEDIA_STAGE TO ROLE HOL_PARTICIPANT;
-- APP2 reads its definition with GET_DDL. Caller's rights, and attendees can't write CONTENT, so calling it fails
GRANT USAGE ON PROCEDURE BANKING_HOL.CONTENT.LOAD_CONTENT(VARCHAR, BOOLEAN) TO ROLE HOL_PARTICIPANT;
