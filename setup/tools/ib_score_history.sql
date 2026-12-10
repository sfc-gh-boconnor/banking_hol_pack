-- =====================================================
-- Makes data/ib/sentiment_history.csv.gz: analyst sentiment for every Dow 30 earnings call
-- BEFORE the live quarter, with the same prompt IB1 attendees use (vignettes/ib1_*/ib1.sql).
-- Run once by the lab owner on a test account after setup/23_ib_seed.sql, then:
--   snow stage copy @BANKING_HOL.MARKETS.IB_SEED/export/ data/ib/ ... (see the last statement)
-- Not run at provisioning: scoring every call in every account would cost millions of tokens.
-- =====================================================
USE ROLE HOL_ADMIN;
USE SCHEMA BANKING_HOL.MARKETS;

CREATE OR REPLACE TEMPORARY TABLE SCORED AS
SELECT c.TICKER, c.EVENT_TIMESTAMP, c.CALL_QUARTER, c.ANALYST_COUNT,
       AI_COMPLETE(
         model => 'claude-sonnet-4-6',
         prompt => 'You are an equity research analyst. Below are the analysts'' questions from the '
                   || c.COMPANY_NAME || ' (' || c.TICKER || ') earnings call of ' || TO_VARCHAR(c.EVENT_TIMESTAMP::DATE)
                   || '. Judge the analysts'' tone only (not management''s): how positive or negative are they about the business? '
                   || 'Score 1 (extremely negative) to 10 (extremely positive), 5 is neutral, and give the reason in one or two sentences naming the themes they pushed on.\n\n'
                   || c.ANALYST_QUESTIONS,
         model_parameters => {'temperature': 0, 'max_tokens': 400},
         response_format => {'type': 'json', 'schema': {'type': 'object',
             'properties': {'score': {'type': 'integer'}, 'reason': {'type': 'string'}},
             'required': ['score', 'reason']}}
       ) AS R
FROM EARNINGS_CALLS c
WHERE c.CALL_QUARTER < (SELECT MIN(CALL_QUARTER) FROM LIVE_QUARTER_CALLS)
  AND c.ANALYST_COUNT > 1 AND c.ANALYST_QUESTIONS IS NOT NULL;

COPY INTO @IB_SEED/export/sentiment_history.csv.gz FROM (
    SELECT TICKER, EVENT_TIMESTAMP, CALL_QUARTER,
           LEAST(GREATEST(R:score::INT, 1), 10) AS SENTIMENT_SCORE, ANALYST_COUNT,
           R:reason::VARCHAR AS SENTIMENT_REASON, 'claude-sonnet-4-6' AS SCORED_WITH
    FROM SCORED WHERE R:score IS NOT NULL ORDER BY TICKER, EVENT_TIMESTAMP)
  FILE_FORMAT = (TYPE = CSV COMPRESSION = GZIP FIELD_OPTIONALLY_ENCLOSED_BY = '"')
  HEADER = TRUE SINGLE = TRUE OVERWRITE = TRUE;
-- then: snow stage copy @BANKING_HOL.MARKETS.IB_SEED/export/sentiment_history.csv.gz data/ib/
