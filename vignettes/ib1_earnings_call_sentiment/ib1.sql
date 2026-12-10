-- =====================================================
-- IB1: Analyst sentiment from earnings calls with AI Functions (answer key)
-- Standalone form: BANKING_HOL.ANALYTICS. In a multi-user account the Lab Companion
-- rewrites ANALYTICS to your own LAB_<USER> database.
-- Based on the quickstart "Quant Research and Data Science with CoCo and AI Functions
-- using Snowflake Public Data" (Apache 2.0), modernised: analysts' questions only,
-- AI_COMPLETE structured output, one live quarter plus the prescored history.
-- =====================================================
USE ROLE HOL_PARTICIPANT;
USE WAREHOUSE BANKING_WH;

-- 1. Score the live quarter: the analysts' tone on each call, 1 to 10
CREATE OR REPLACE TABLE BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT AS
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

-- 2. Add the earlier quarters, scored the same way at provisioning
INSERT INTO BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT
SELECT h.TICKER, d.COMPANY_NAME, h.EVENT_TIMESTAMP, h.CALL_QUARTER, h.ANALYST_COUNT,
       h.SENTIMENT_SCORE, h.SENTIMENT_REASON, 'history'
FROM BANKING_HOL.MARKETS.SENTIMENT_HISTORY h
JOIN BANKING_HOL.MARKETS.DOW30 d ON d.TICKER = h.TICKER;

SELECT TICKER, SENTIMENT_SCORE, ANALYST_COUNT, SENTIMENT_REASON
FROM BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT WHERE SOURCE = 'live' ORDER BY SENTIMENT_SCORE DESC;

-- 3. Sentiment by theme (AI_SENTIMENT reads up to 2,048 tokens, so the first ~6,000 characters),
--    and what analysts pushed on across the quarter
SELECT TICKER, AI_SENTIMENT(LEFT(ANALYST_QUESTIONS, 6000), ['demand', 'margins', 'guidance', 'capital return', 'AI']):categories AS THEMES
FROM BANKING_HOL.MARKETS.LIVE_QUARTER_CALLS WHERE TICKER IN ('JPM', 'GS', 'AXP', 'V');

SELECT AI_AGG(TICKER || ' (' || SENTIMENT_SCORE || '/10): ' || SENTIMENT_REASON,
              'List the five themes analysts pushed on most this quarter across these companies. For each: the theme, the companies, and whether the tone was positive or negative.') AS QUARTER_THEMES
FROM BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT WHERE SOURCE = 'live';

-- 4. Search the reasons in plain English. The searched text carries the company, call date and
--    score as well as the reason, so whoever reads a result (a person or IB3's agent) knows which call it is.
CREATE OR REPLACE CORTEX SEARCH SERVICE BANKING_HOL.ANALYTICS.IB_SENTIMENT_SEARCH
  ON SEARCH_TEXT
  ATTRIBUTES TICKER, CALL_QUARTER
  WAREHOUSE = BANKING_WH
  TARGET_LAG = '1 day'
  AS SELECT COMPANY_NAME || ' (' || TICKER || '), earnings call on ' || TO_VARCHAR(EVENT_TIMESTAMP::DATE)
            || ', analyst sentiment ' || SENTIMENT_SCORE || '/10: ' || SENTIMENT_REASON AS SEARCH_TEXT,
            TICKER, COMPANY_NAME, EVENT_TIMESTAMP, CALL_QUARTER, SENTIMENT_SCORE, ANALYST_COUNT, SENTIMENT_REASON
     FROM BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT;

SELECT PARSE_JSON(SNOWFLAKE.CORTEX.SEARCH_PREVIEW('BANKING_HOL.ANALYTICS.IB_SENTIMENT_SEARCH',
  '{"query": "concerns about margins and pricing pressure", "columns": ["TICKER", "CALL_QUARTER", "SENTIMENT_SCORE", "SENTIMENT_REASON"], "limit": 5}')):results AS RESULTS;

-- 5. A semantic view for Cortex Analyst
CREATE OR REPLACE SEMANTIC VIEW BANKING_HOL.ANALYTICS.SV_IB_SENTIMENT
  TABLES (
    s AS BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT PRIMARY KEY (TICKER, EVENT_TIMESTAMP)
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

SELECT * FROM SEMANTIC_VIEW(BANKING_HOL.ANALYTICS.SV_IB_SENTIMENT
  DIMENSIONS s.call_quarter METRICS s.avg_sentiment, s.calls) ORDER BY CALL_QUARTER;
