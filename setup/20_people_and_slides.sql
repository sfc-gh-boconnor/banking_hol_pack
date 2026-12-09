-- =====================================================
-- BANKING HOL PACK - FACILITATOR SETUP
-- STEP 20: PEOPLE PROFILES, PHOTOS AND EDITABLE SLIDES
--
-- LAB.PEOPLE holds who is running the lab (facilitator, helpers) and, optionally, attendees: name, job title and
-- a small photo. Snowflake users have no job title and the Snowsight picture can't be set by SQL, so the Lab
-- Companion keeps them here. The browser shrinks each photo before upload:
--   PHOTO  256 x 256 JPEG, under 40 KB   (slides, profiles)
--   THUMB   64 x  64 JPEG, under  8 KB   (beside messages)
-- CONTENT.SLIDE_DECKS holds the facilitator's opening slides as structured JSON. Every save is a new row, so
-- Undo removes the newest row and Reset adds a row with no SPEC (the built-in deck).
--
-- Only the Lab Companion writes these tables, as HOL_ADMIN. Attendees have no SQL grant on them.
-- Run as ACCOUNTADMIN after 19_short_link.sql. Safe to re-run: nothing is dropped.
-- =====================================================

USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.PEOPLE (
    USER_NAME      VARCHAR(255) NOT NULL,
    FIRST_NAME     VARCHAR(100),
    LAST_NAME      VARCHAR(100),
    EMAIL          VARCHAR(255),
    JOB_TITLE      VARCHAR(150),
    ROLE_LABEL     VARCHAR(30),                 -- FACILITATOR, HELPER or ATTENDEE
    PHOTO          BINARY(65536),
    THUMB          BINARY(8192),
    SHOW_ON_SLIDES BOOLEAN DEFAULT FALSE,
    PHOTO_VERSION  NUMBER DEFAULT 0,
    UPDATED_AT     TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    UPDATED_BY     VARCHAR(255),
    PRIMARY KEY (USER_NAME)
) COMMENT = 'Lab Companion profiles: job title and small JPEG photos. Written only by the app (HOL_ADMIN)';

-- 16_content.sql runs later, in the PROVISION_CONTENT task, so on a new account CONTENT may not exist yet.
-- Same definition as 16, which then leaves it alone (IF NOT EXISTS).
CREATE SCHEMA IF NOT EXISTS BANKING_HOL.CONTENT
    COMMENT = 'Lab Companion content loaded from the lab repo: modules, steps, clips and their search index';

CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.SLIDE_DECKS (
    DECK_ID     VARCHAR(50) NOT NULL,
    VERSION     NUMBER NOT NULL,
    SPEC        VARIANT,                        -- NULL means the built-in deck
    NOTE        VARCHAR(500),
    CREATED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    CREATED_BY  VARCHAR(255),
    PRIMARY KEY (DECK_ID, VERSION)
) COMMENT = 'Lab Companion opening slides, one row per save (Undo and Reset use the history)';

-- REMOVE_ATTENDEE (owned by HOL_LAB_OPS, 17_multi_user.sql) also deletes the person's profile and photo
GRANT SELECT, DELETE ON TABLE BANKING_HOL.LAB.PEOPLE TO ROLE HOL_LAB_OPS;

-- Pictures and videos for picture and video slides: the Team poster (drawn in the browser), or files an SE
-- prepares locally with CoCo desktop and pushes with setup/tools/slides_sync.py. Nothing here needs the app
-- redeploying: the app reads this table on demand. Up to 8 MB a file (the BINARY limit).
-- Kept apart from CONTENT.MEDIA_STAGE on purpose: the content reload describes every file there and puts it
-- in the lab search, which slide media shouldn't be in.
CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.SLIDE_IMAGES (
    IMAGE_ID      VARCHAR(40) NOT NULL DEFAULT UUID_STRING(),
    NAME          VARCHAR(200),
    CONTENT_TYPE  VARCHAR(40) DEFAULT 'image/png',
    DATA          BINARY(8388608),
    BYTES         NUMBER,
    SHA256        VARCHAR(64),
    CREATED_AT    TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    CREATED_BY    VARCHAR(255),
    PRIMARY KEY (IMAGE_ID)
) COMMENT = 'Lab Companion picture and video slides (PNG, JPEG, WebP, GIF, MP4, WebM; up to 8 MB). Written by the app and slides_sync.py as HOL_ADMIN';

-- Where slides_sync.py puts a file before IMPORT_SLIDE_MEDIA reads it into SLIDE_IMAGES (slides_sync.py removes it afterwards)
CREATE STAGE IF NOT EXISTS BANKING_HOL.CONTENT.SLIDE_UPLOADS
  ENCRYPTION = (TYPE = 'SNOWFLAKE_SSE') DIRECTORY = (ENABLE = TRUE)
  COMMENT = 'Temporary landing place for slide pictures and videos (setup/tools/slides_sync.py)';

-- IMPORT_SLIDE_MEDIA(FILE_NAME, NAME, CONTENT_TYPE): reads FILE_NAME from SLIDE_UPLOADS, checks it really is that kind
-- of file and within 8 MB, stores it once (the same bytes give the same IMAGE_ID) and returns the IMAGE_ID.
-- A procedure can't REMOVE a staged file, so the caller (slides_sync.py) removes it afterwards.
CREATE OR REPLACE PROCEDURE BANKING_HOL.CONTENT.IMPORT_SLIDE_MEDIA(FILE_NAME VARCHAR, NAME VARCHAR, CONTENT_TYPE VARCHAR)
RETURNS VARCHAR
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Slide media: read an uploaded picture or video into SLIDE_IMAGES and return its id'
AS
$$
import hashlib, re
from snowflake.snowpark.files import SnowflakeFile

MAX = 8 * 1024 * 1024
KINDS = {
    "image/png": lambda b: b[:8] == b"\x89PNG\r\n\x1a\n",
    "image/jpeg": lambda b: b[:3] == b"\xff\xd8\xff",
    "image/gif": lambda b: b[:4] == b"GIF8",
    "image/webp": lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP",
    "video/mp4": lambda b: b[4:8] == b"ftyp",
    "video/webm": lambda b: b[:4] == b"\x1a\x45\xdf\xa3",
}


def run(session, file_name, name, content_type):
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,120}", file_name or "") or ".." in file_name:
        raise ValueError("Not a usable file name")
    check = KINDS.get(content_type)
    if not check:
        raise ValueError("Unsupported type " + str(content_type) + ": use PNG, JPEG, GIF, WebP, MP4 or WebM")
    with SnowflakeFile.open("@BANKING_HOL.CONTENT.SLIDE_UPLOADS/" + file_name, "rb", require_scoped_url=False) as f:
        data = f.read()
    if len(data) > MAX:
        raise ValueError("That file is %.1f MB; the limit is 8 MB. Compress it first" % (len(data) / 1048576))
    if len(data) < 100 or not check(data):
        raise ValueError("The file is not really " + content_type)
    sha = hashlib.sha256(data).hexdigest()
    found = session.sql("SELECT IMAGE_ID FROM BANKING_HOL.CONTENT.SLIDE_IMAGES WHERE SHA256 = ? LIMIT 1", params=[sha]).collect()
    if found:
        image_id = found[0][0]
    else:
        image_id = session.sql("SELECT UUID_STRING()").collect()[0][0]
        session.sql(
            "INSERT INTO BANKING_HOL.CONTENT.SLIDE_IMAGES (IMAGE_ID, NAME, CONTENT_TYPE, DATA, BYTES, SHA256, CREATED_BY) SELECT ?, ?, ?, ?, ?, ?, CURRENT_USER()",
            params=[image_id, (name or file_name)[:200], content_type, data, len(data), sha],
        ).collect()
    return image_id
$$;
