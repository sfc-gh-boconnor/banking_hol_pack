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

-- Pictures for picture slides, such as the Team poster (Facilitator > Admin > Team). The app draws the PNG in the
-- browser from people's profile photos and saves it here; a deck's picture slide points at IMAGE_ID.
CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.SLIDE_IMAGES (
    IMAGE_ID    VARCHAR(40) NOT NULL DEFAULT UUID_STRING(),
    NAME        VARCHAR(200),
    PNG         BINARY(4194304),
    BYTES       NUMBER,
    CREATED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    CREATED_BY  VARCHAR(255),
    PRIMARY KEY (IMAGE_ID)
) COMMENT = 'Lab Companion picture slides (PNG, up to 4 MB). Written only by the app (HOL_ADMIN)';
