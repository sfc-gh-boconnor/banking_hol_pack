-- =====================================================
-- VIGNETTE APP2: SEE HOW THIS LAB WAS BUILT, ALL ON SNOWFLAKE   (~35 min)
-- Answer key: what Cortex Code builds from the README prompts.
-- Needs setup/16_content.sql (BANKING_HOL.CONTENT and LAB_CONTENT_SEARCH).
-- =====================================================
USE ROLE HOL_PARTICIPANT;
USE WAREHOUSE BANKING_WH;

-- 1. What the lab is made of
SELECT 'MODULES' AS WHAT, COUNT(*) AS N FROM BANKING_HOL.CONTENT.MODULES
UNION ALL SELECT 'STEPS', COUNT(*) FROM BANKING_HOL.CONTENT.STEPS
UNION ALL SELECT 'CATCHUPS', COUNT(*) FROM BANKING_HOL.CONTENT.CATCHUPS
UNION ALL SELECT 'MEDIA', COUNT(*) FROM BANKING_HOL.CONTENT.MEDIA
UNION ALL SELECT 'FILES ON MEDIA_STAGE', COUNT(*) FROM DIRECTORY(@BANKING_HOL.CONTENT.MEDIA_STAGE);

SELECT m.CODE, m.TITLE, m.PERSONA, COUNT(*) AS STEPS
  FROM BANKING_HOL.CONTENT.MODULES m
  JOIN BANKING_HOL.CONTENT.STEPS s ON s.MODULE_CODE = m.CODE
 GROUP BY ALL ORDER BY STEPS DESC LIMIT 5;

SELECT GET_DDL('PROCEDURE', 'BANKING_HOL.CONTENT.LOAD_CONTENT(VARCHAR, BOOLEAN)');

-- 2. What AI saw in a clip
SELECT FILE_NAME, STEP_TITLE, DESCRIPTION FROM BANKING_HOL.CONTENT.MEDIA WHERE MODULE_CODE = 'DA3' ORDER BY STEP_NO;

SELECT AI_COMPLETE('gemini-3.8-flash',
    'In 3 short sentences, say what the user clicks, in order, and what is on screen at the end. Name the buttons and menus exactly.',
    TO_FILE('@BANKING_HOL.CONTENT.MEDIA_STAGE', 'da3_map_h3.mp4')) AS MY_DESCRIPTION;

-- 3. Search the lab in plain English
SELECT r.value:SOURCE_TYPE::VARCHAR AS SOURCE_TYPE, r.value:MODULE_CODE::VARCHAR AS MODULE_CODE,
       r.value:STEP_NO::VARCHAR AS STEP_NO, r.value:TITLE::VARCHAR AS TITLE, r.value:MEDIA_FILE::VARCHAR AS MEDIA_FILE
  FROM TABLE(FLATTEN(PARSE_JSON(SNOWFLAKE.CORTEX.SEARCH_PREVIEW('BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH',
       '{"query": "where do I switch a map to H3 hexagons",
         "columns": ["SOURCE_TYPE", "MODULE_CODE", "STEP_NO", "TITLE", "MEDIA_FILE"],
         "filter": {"@eq": {"AUDIENCE": "attendee"}}, "limit": 5}')):results)) r;

SELECT r.value:MODULE_CODE::VARCHAR AS MODULE_CODE, r.value:STEP_NO::VARCHAR AS STEP_NO, r.value:TITLE::VARCHAR AS TITLE
  FROM TABLE(FLATTEN(PARSE_JSON(SNOWFLAKE.CORTEX.SEARCH_PREVIEW('BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH',
       '{"query": "build an agent that can search documents",
         "columns": ["MODULE_CODE", "STEP_NO", "TITLE"],
         "filter": {"@eq": {"SOURCE_TYPE": "step"}}, "limit": 5}')):results)) r;

-- 4. Your own lab search
CREATE OR REPLACE TABLE BANKING_HOL.APPS.LAB_GUIDE_CHUNKS AS
SELECT CHUNK_ID, SOURCE_TYPE, MODULE_CODE, MODULE_TITLE, PERSONA, STEP_NO::VARCHAR AS STEP_NO, TITLE, MEDIA_FILE, TEXT
  FROM BANKING_HOL.CONTENT.SEARCH_CHUNKS
 WHERE AUDIENCE = 'attendee';

CREATE OR REPLACE CORTEX SEARCH SERVICE BANKING_HOL.APPS.LAB_GUIDE_SEARCH
    ON TEXT
    ATTRIBUTES SOURCE_TYPE, MODULE_CODE, PERSONA
    WAREHOUSE = BANKING_WH
    TARGET_LAG = '1 hour'
    COMMENT = 'APP2: my copy of the lab content, searchable'
AS SELECT CHUNK_ID, SOURCE_TYPE, MODULE_CODE, MODULE_TITLE, PERSONA, STEP_NO, TITLE, MEDIA_FILE, TEXT
     FROM BANKING_HOL.APPS.LAB_GUIDE_CHUNKS;

SHOW CORTEX SEARCH SERVICES LIKE 'LAB_GUIDE_SEARCH' IN SCHEMA BANKING_HOL.APPS;

-- 5. Add a tip and find it
INSERT INTO BANKING_HOL.APPS.LAB_GUIDE_CHUNKS (CHUNK_ID, SOURCE_TYPE, MODULE_CODE, TITLE, TEXT)
VALUES ('note:1', 'note', 'APP2', 'My tip', 'Open the executive demo before the client meeting so the story is ready');

ALTER CORTEX SEARCH SERVICE BANKING_HOL.APPS.LAB_GUIDE_SEARCH REFRESH;

SELECT r.value:TITLE::VARCHAR AS TITLE, r.value:TEXT::VARCHAR AS TEXT
  FROM TABLE(FLATTEN(PARSE_JSON(SNOWFLAKE.CORTEX.SEARCH_PREVIEW('BANKING_HOL.APPS.LAB_GUIDE_SEARCH',
       '{"query": "prepare for a client meeting", "columns": ["TITLE", "TEXT"],
         "filter": {"@eq": {"SOURCE_TYPE": "note"}}, "limit": 3}')):results)) r;

-- 6. An assistant for the lab
CREATE OR REPLACE AGENT BANKING_HOL.AGENTS.LAB_GUIDE_AGENT
  COMMENT = 'APP2: answers questions about the hands-on lab from LAB_GUIDE_SEARCH'
  PROFILE = '{"display_name": "Lab Guide"}'
  FROM SPECIFICATION
  $$
  models:
    orchestration: auto
  instructions:
    response: >
      Answer questions about this hands-on lab from the LabGuide search results only.
      Say which module and step to open (for example DA3 step 4) and what to click, in a few short lines.
      If the results don't answer the question, say so.
  tools:
    - tool_spec:
        type: cortex_search
        name: LabGuide
        description: Every module, step, prompt and clip of the hands-on lab, plus tips added by the attendee.
  tool_resources:
    LabGuide:
      search_service: BANKING_HOL.APPS.LAB_GUIDE_SEARCH
      id_column: CHUNK_ID
      title_column: TITLE
      max_results: 6
  $$;

SHOW AGENTS LIKE 'LAB_GUIDE_AGENT' IN SCHEMA BANKING_HOL.AGENTS;
