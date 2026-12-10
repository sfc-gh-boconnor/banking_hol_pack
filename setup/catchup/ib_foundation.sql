-- =====================================================
-- BANKING HOL PACK - CATCH-UP SCRIPT
-- IB FOUNDATION (what IB1 and IB2 build, for IB3)
--
-- Run this if you skipped IB1 or IB2. Safe to re-run: it only builds what is missing, so it
-- keeps your own sentiment table, search service, semantic view and model.
--   1. IB1: scores this quarter's Dow 30 calls with AI_COMPLETE (about 30 calls, under a
--      minute) and adds the prescored history, into ANALYTICS.IB_ANALYST_SENTIMENT
--   2. IB1: the search service IB_SENTIMENT_SEARCH and the semantic view SV_IB_SENTIMENT
--   3. IB2: the momentum model, predictions and backtest, with BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM
--      (about 2 minutes)
-- Keep sections 1 and 2 in step with vignettes/ib1_earnings_call_sentiment/ib1.sql.
-- =====================================================

USE ROLE {{ LAB_ROLE }};
USE SECONDARY ROLES NONE;   -- see exactly what an attendee sees
USE WAREHOUSE BANKING_WH;
USE SCHEMA {{ LAB_DB }}.ANALYTICS;

-- =====================================================
-- 1. Analyst sentiment, if missing
-- =====================================================
CALL BANKING_HOL.LAB.CATCHUP_STEP(1, 4, 'Scoring this quarter''s earnings calls with AI_COMPLETE');
CREATE TABLE IF NOT EXISTS {{ LAB_DB }}.ANALYTICS.IB_ANALYST_SENTIMENT AS
SELECT c.TICKER, c.COMPANY_NAME, c.EVENT_TIMESTAMP, c.CALL_QUARTER, c.ANALYST_COUNT,
       LEAST(GREATEST(r:score::INT, 1), 10) AS SENTIMENT_SCORE,
       r:reason::VARCHAR AS SENTIMENT_REASON,
       'live'::VARCHAR(10) AS SOURCE
FROM (
    SELECT c.*,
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
           ) AS r
    FROM BANKING_HOL.MARKETS.LIVE_QUARTER_CALLS c
    WHERE c.ANALYST_COUNT > 1
) c;

CALL BANKING_HOL.LAB.CATCHUP_STEP(2, 4, 'Adding the earlier quarters');
INSERT INTO {{ LAB_DB }}.ANALYTICS.IB_ANALYST_SENTIMENT
SELECT h.TICKER, d.COMPANY_NAME, h.EVENT_TIMESTAMP, h.CALL_QUARTER, h.ANALYST_COUNT,
       h.SENTIMENT_SCORE, h.SENTIMENT_REASON, 'history'
FROM BANKING_HOL.MARKETS.SENTIMENT_HISTORY h
JOIN BANKING_HOL.MARKETS.DOW30 d ON d.TICKER = h.TICKER
WHERE NOT EXISTS (SELECT 1 FROM {{ LAB_DB }}.ANALYTICS.IB_ANALYST_SENTIMENT s WHERE s.SOURCE = 'history');

-- =====================================================
-- 2. Search service and semantic view, if missing
-- =====================================================
CALL BANKING_HOL.LAB.CATCHUP_STEP(3, 4, 'Building the search service and semantic view');
CREATE CORTEX SEARCH SERVICE IF NOT EXISTS {{ LAB_DB }}.ANALYTICS.IB_SENTIMENT_SEARCH
  ON SEARCH_TEXT
  ATTRIBUTES TICKER, CALL_QUARTER
  WAREHOUSE = BANKING_WH
  TARGET_LAG = '1 day'
  AS SELECT COMPANY_NAME || ' (' || TICKER || '), earnings call on ' || TO_VARCHAR(EVENT_TIMESTAMP::DATE)
            || ', analyst sentiment ' || SENTIMENT_SCORE || '/10: ' || SENTIMENT_REASON AS SEARCH_TEXT,
            TICKER, COMPANY_NAME, EVENT_TIMESTAMP, CALL_QUARTER, SENTIMENT_SCORE, ANALYST_COUNT, SENTIMENT_REASON
     FROM {{ LAB_DB }}.ANALYTICS.IB_ANALYST_SENTIMENT;

CREATE SEMANTIC VIEW IF NOT EXISTS {{ LAB_DB }}.ANALYTICS.SV_IB_SENTIMENT
  TABLES (
    s AS {{ LAB_DB }}.ANALYTICS.IB_ANALYST_SENTIMENT PRIMARY KEY (TICKER, EVENT_TIMESTAMP)
      COMMENT = 'Analyst sentiment on Dow 30 earnings calls, one row per call'
  )
  FACTS (
    s.score AS SENTIMENT_SCORE COMMENT = 'Analyst tone, 1 extremely negative to 10 extremely positive, 5 neutral',
    s.analysts AS ANALYST_COUNT COMMENT = 'Number of analysts who asked questions'
  )
  DIMENSIONS (
    s.ticker AS TICKER WITH SYNONYMS = ('stock', 'symbol') COMMENT = 'Stock ticker',
    s.company AS COMPANY_NAME WITH SYNONYMS = ('company', 'name') COMMENT = 'Company name',
    s.call_date AS EVENT_TIMESTAMP::DATE COMMENT = 'Date of the earnings call',
    s.call_quarter AS CALL_QUARTER COMMENT = 'Calendar quarter of the call (first day)',
    s.reason AS SENTIMENT_REASON COMMENT = 'Why the analysts sounded that way, in one or two sentences'
  )
  METRICS (
    s.avg_sentiment AS AVG(SENTIMENT_SCORE) COMMENT = 'Average analyst sentiment score',
    s.calls AS COUNT(*) COMMENT = 'Number of earnings calls',
    s.avg_analysts AS AVG(ANALYST_COUNT) COMMENT = 'Average analysts per call'
  )
  COMMENT = 'IB1: analyst sentiment on Dow 30 earnings calls';

-- =====================================================
-- 3. The IB2 model and predictions, if missing
-- =====================================================
CALL BANKING_HOL.LAB.CATCHUP_STEP(4, 4, 'Training the momentum model and predicting the next 5 days');
EXECUTE IMMEDIATE $$
BEGIN
    IF ((SELECT COUNT(*) FROM {{ LAB_DB }}.INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = 'ML' AND TABLE_NAME = 'IB_PREDICTIONS') = 0) THEN
        CALL BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM('{{ LAB_DB }}.ML');
    END IF;
    RETURN 'IB2 ready';
END;
$$;
