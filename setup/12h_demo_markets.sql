-- =====================================================
-- BANKING HOL PACK - EXECUTIVE DEMO
-- STEP 12h: THE INVESTMENT BANKING TOUR (BANKING_DEMO.MARKETS, ML, INSIGHTS, EXEC)
--
-- The demo's own copy of the IB1-IB3 data and model, so the "Investment banking" tour
-- never reads lab objects at query time and works before any attendee has run IB2:
--   MARKETS.DOW30, FSI_DATA, EARNINGS_CALLS, SENTIMENT_HISTORY   copies of BANKING_HOL.MARKETS
--   INSIGHTS.DEMO_IB_SENTIMENT          each company's latest scored call (prescored: no AI cost here)
--   INSIGHTS.DEMO_IB_SENTIMENT_RETURNS  every scored call with the stock's next 63 trading days, and the Dow's
--   ML.IB_MOMENTUM_MODEL                IB2's walk-forward model, a version per test quarter, plus
--   ML.IB_BACKTEST, ML.IB_PREDICTIONS   its backtest and latest predictions (BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM)
--   INSIGHTS.DEMO_IB_PICKS              every ticker's prediction and rank, the top and bottom 5 marked
--   INSIGHTS.DEMO_IB_MODEL_VERSIONS     the model's versions, captured at build time
--   EXEC.DEMO_SV_MARKETS                the semantic view behind the assistant's MarketsAnalyst tool (12d, 12e)
-- The market data is real (Snowflake Public Data, listing GZTSZ290BV255), unlike the rest of the demo.
-- Runs after 12c and before 12d (the assistant names DEMO_SV_MARKETS), as HOL_ADMIN. 12a drops the whole
-- database on every Rebuild, so this script creates everything it uses. Training takes about 2 minutes.
-- =====================================================
USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;

CREATE OR REPLACE SCHEMA BANKING_DEMO.MARKETS COMMENT = 'Executive demo: copy of the Investment Banking data (Snowflake Public Data)';
CREATE OR REPLACE SCHEMA BANKING_DEMO.ML      COMMENT = 'Executive demo: the momentum model, its backtest and predictions';
CREATE SCHEMA IF NOT EXISTS BANKING_DEMO.INSIGHTS;
CREATE SCHEMA IF NOT EXISTS BANKING_DEMO.EXEC;

-- ---------- The data, copied ----------
CREATE TABLE BANKING_DEMO.MARKETS.DOW30             AS SELECT * FROM BANKING_HOL.MARKETS.DOW30;
CREATE TABLE BANKING_DEMO.MARKETS.FSI_DATA          AS SELECT * FROM BANKING_HOL.MARKETS.FSI_DATA;
CREATE TABLE BANKING_DEMO.MARKETS.EARNINGS_CALLS    AS SELECT TICKER, COMPANY_NAME, FISCAL_PERIOD, FISCAL_YEAR, EVENT_TIMESTAMP, CALL_QUARTER, ANALYST_COUNT
                                                       FROM BANKING_HOL.MARKETS.EARNINGS_CALLS;
CREATE TABLE BANKING_DEMO.MARKETS.SENTIMENT_HISTORY AS SELECT * FROM BANKING_HOL.MARKETS.SENTIMENT_HISTORY;

-- ---------- Stop 1: each company's latest scored earnings call ----------
CREATE OR REPLACE TABLE BANKING_DEMO.INSIGHTS.DEMO_IB_SENTIMENT
  COMMENT = 'Exec demo: each Dow 30 company''s latest scored earnings call, with the change from the call before'
AS
SELECT s.TICKER, d.COMPANY_NAME, s.EVENT_TIMESTAMP, s.CALL_QUARTER,
       COALESCE(c.FISCAL_PERIOD || ' ' || c.FISCAL_YEAR, TO_VARCHAR(s.CALL_QUARTER, 'YYYY-MM')) AS FISCAL_PERIOD,
       s.SENTIMENT_SCORE, s.SENTIMENT_SCORE - LAG(s.SENTIMENT_SCORE) OVER (PARTITION BY s.TICKER ORDER BY s.EVENT_TIMESTAMP) AS SENTIMENT_CHANGE,
       s.ANALYST_COUNT, s.SENTIMENT_REASON, s.SCORED_WITH
FROM BANKING_DEMO.MARKETS.SENTIMENT_HISTORY s
JOIN BANKING_DEMO.MARKETS.DOW30 d USING (TICKER)
LEFT JOIN BANKING_DEMO.MARKETS.EARNINGS_CALLS c ON c.TICKER = s.TICKER AND c.EVENT_TIMESTAMP = s.EVENT_TIMESTAMP
QUALIFY ROW_NUMBER() OVER (PARTITION BY s.TICKER ORDER BY s.EVENT_TIMESTAMP DESC) = 1;

-- ---------- Stop 2: does sentiment predict returns? ----------
-- From the last close before the call day to 63 trading days later (about a quarter), the stock and
-- the average Dow 30 stock over the same dates. Calls too recent for a full 63 days are left out.
-- The prices are not split-adjusted (NVDA's 10-for-1 looks like -90% in a day), so returns come from a
-- cumulative log price that skips any one-day fall worse than -50%: a 2-for-1 split is -69%, and no
-- Dow 30 stock has really fallen that far in a day since 2020 (the worst is UNH, -22%).
CREATE OR REPLACE TABLE BANKING_DEMO.INSIGHTS.DEMO_IB_SENTIMENT_RETURNS
  COMMENT = 'Exec demo: each scored earnings call with the stock''s split-adjusted 63-trading-day return after it, against the Dow 30 average (fractions: 0.05 = 5%)'
AS
WITH px AS (
    SELECT TICKER, DATE, DATE::TIMESTAMP_NTZ AS DATE_TS, ROW_NUMBER() OVER (PARTITION BY TICKER ORDER BY DATE) AS N,
           SUM(IFF(R_1 < -0.5, 0, R_1)) OVER (PARTITION BY TICKER ORDER BY DATE ROWS UNBOUNDED PRECEDING) AS LOG_PRICE
    FROM BANKING_DEMO.MARKETS.FSI_DATA),
calls AS (
    SELECT s.*, DATE_TRUNC('day', s.EVENT_TIMESTAMP) AS CALL_DAY FROM BANKING_DEMO.MARKETS.SENTIMENT_HISTORY s),
base AS (
    SELECT c.TICKER, c.EVENT_TIMESTAMP, c.CALL_QUARTER, c.SENTIMENT_SCORE, c.ANALYST_COUNT, b.DATE AS BASE_DATE, b.LOG_PRICE AS BASE_LP, b.N
    FROM calls c ASOF JOIN px b MATCH_CONDITION (c.CALL_DAY > b.DATE_TS) ON c.TICKER = b.TICKER),
win AS (
    SELECT a.*, e.DATE AS END_DATE, EXP(e.LOG_PRICE - a.BASE_LP) - 1 AS RETURN_63D
    FROM base a JOIN px e ON e.TICKER = a.TICKER AND e.N = a.N + 63),
dow AS (
    SELECT w.TICKER, w.EVENT_TIMESTAMP, AVG(EXP(pe.LOG_PRICE - pb.LOG_PRICE) - 1) AS DOW_RETURN_63D
    FROM win w
    JOIN px pb ON pb.DATE = w.BASE_DATE
    JOIN px pe ON pe.DATE = w.END_DATE AND pe.TICKER = pb.TICKER
    GROUP BY 1, 2)
SELECT w.TICKER, d.COMPANY_NAME, w.EVENT_TIMESTAMP, w.CALL_QUARTER, w.SENTIMENT_SCORE, w.ANALYST_COUNT,
       CASE WHEN w.SENTIMENT_SCORE <= 4 THEN 'LOW (1-4)' WHEN w.SENTIMENT_SCORE <= 6 THEN 'MID (5-6)' ELSE 'HIGH (7-10)' END AS SENTIMENT_BAND,
       w.BASE_DATE, w.END_DATE, ROUND(w.RETURN_63D, 4) AS RETURN_63D, ROUND(x.DOW_RETURN_63D, 4) AS DOW_RETURN_63D,
       ROUND(w.RETURN_63D - x.DOW_RETURN_63D, 4) AS EXCESS_RETURN_63D
FROM win w
JOIN dow x USING (TICKER, EVENT_TIMESTAMP)
JOIN BANKING_DEMO.MARKETS.DOW30 d USING (TICKER);

-- ---------- Stop 3: the momentum model, tested walk-forward (IB2's procedure, into the demo's ML schema) ----------
-- HOL_ADMIN's USAGE on the procedure is granted in setup/23_ib_seed.sql
CALL BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM('BANKING_DEMO.ML');

SHOW VERSIONS IN MODEL BANKING_DEMO.ML.IB_MOMENTUM_MODEL;
CREATE OR REPLACE TABLE BANKING_DEMO.INSIGHTS.DEMO_IB_MODEL_VERSIONS
  COMMENT = 'Exec demo: the momentum model''s versions in the Model Registry, one per test quarter, with their backtest'
AS
SELECT v."name"::VARCHAR AS MODEL_VERSION, v."comment"::VARCHAR AS VERSION_COMMENT,
       v."is_default_version"::VARCHAR = 'true' AS IS_DEFAULT, TO_VARCHAR(v."created_on"::TIMESTAMP_LTZ, 'YYYY-MM-DD HH24:MI') AS REGISTERED_ON,
       b.TEST_QUARTER, ROUND(b.RANK_IC, 4) AS RANK_IC, ROUND(b.LONG_SHORT_5D, 5) AS LONG_SHORT_5D, b.TEST_ROWS
FROM TABLE(RESULT_SCAN(LAST_QUERY_ID())) v
LEFT JOIN BANKING_DEMO.ML.IB_BACKTEST b ON b.MODEL_VERSION = v."name"::VARCHAR;

-- ---------- Stop 4: this week's picks, with each company's latest sentiment ----------
CREATE OR REPLACE TABLE BANKING_DEMO.INSIGHTS.DEMO_IB_PICKS
  COMMENT = 'Exec demo: every Dow 30 ticker''s predicted 5-day return and rank from the default model version, the top and bottom 5 marked, with latest call sentiment'
AS
SELECT p.TICKER, d.COMPANY_NAME, TRY_TO_DATE(p.AS_OF_DATE::VARCHAR) AS AS_OF_DATE, p.MODEL_VERSION,
       ROUND(p.PREDICTED_RETURN_5D, 5) AS PREDICTED_RETURN_5D, p.PREDICTED_RANK,
       CASE WHEN p.PREDICTED_RANK <= 5 THEN 'TOP 5' WHEN p.PREDICTED_RANK > COUNT(*) OVER () - 5 THEN 'BOTTOM 5' ELSE 'MIDDLE' END AS PICK,
       s.SENTIMENT_SCORE AS LATEST_SENTIMENT, s.SENTIMENT_CHANGE, s.FISCAL_PERIOD AS SENTIMENT_PERIOD
FROM BANKING_DEMO.ML.IB_PREDICTIONS p
JOIN BANKING_DEMO.MARKETS.DOW30 d USING (TICKER)
LEFT JOIN BANKING_DEMO.INSIGHTS.DEMO_IB_SENTIMENT s USING (TICKER);

-- ---------- The assistant's semantic view ----------
CREATE OR REPLACE SEMANTIC VIEW BANKING_DEMO.EXEC.DEMO_SV_MARKETS
  TABLES (
    calls AS BANKING_DEMO.INSIGHTS.DEMO_IB_SENTIMENT_RETURNS PRIMARY KEY (TICKER, EVENT_TIMESTAMP)
      WITH SYNONYMS = ('earnings calls', 'analyst sentiment', 'sentiment history')
      COMMENT = 'Every scored Dow 30 earnings call since 2024: analyst sentiment (1-10) and the stock''s return over the next 63 trading days, against the Dow average',
    picks AS BANKING_DEMO.INSIGHTS.DEMO_IB_PICKS PRIMARY KEY (TICKER)
      WITH SYNONYMS = ('predictions', 'stock picks', 'winners and losers')
      COMMENT = 'The momentum model''s latest predicted 5-day return and rank per stock, with its latest call sentiment',
    backtest AS BANKING_DEMO.ML.IB_BACKTEST PRIMARY KEY (TEST_QUARTER)
      WITH SYNONYMS = ('model performance', 'walk-forward test')
      COMMENT = 'The momentum model tested on each of its last 4 quarters, trained only on earlier data'
  )
  RELATIONSHIPS (call_pick AS calls (TICKER) REFERENCES picks)
  FACTS (
    calls.sentiment_score AS SENTIMENT_SCORE, calls.analyst_count AS ANALYST_COUNT,
    calls.return_63d AS RETURN_63D COMMENT = 'Stock return over 63 trading days after the call, a fraction (0.05 = 5%)',
    calls.excess_return_63d AS EXCESS_RETURN_63D COMMENT = 'Stock return minus the Dow 30 average over the same dates, a fraction',
    picks.predicted_return_5d AS PREDICTED_RETURN_5D COMMENT = 'Predicted log return over the next 5 trading days, a fraction',
    picks.predicted_rank AS PREDICTED_RANK COMMENT = '1 = highest predicted return',
    picks.latest_sentiment AS LATEST_SENTIMENT, picks.sentiment_change AS SENTIMENT_CHANGE COMMENT = 'Latest call sentiment minus the call before (positive = rising)',
    backtest.rank_ic AS RANK_IC COMMENT = 'Average daily Spearman rank correlation of predicted vs actual returns',
    backtest.long_short_5d AS LONG_SHORT_5D COMMENT = 'Average 5-day return of the top 5 predicted minus the bottom 5, a fraction',
    backtest.rmse AS RMSE
  )
  DIMENSIONS (
    calls.ticker AS TICKER, calls.company AS COMPANY_NAME WITH SYNONYMS = ('company', 'stock'),
    calls.call_quarter AS CALL_QUARTER WITH SYNONYMS = ('quarter'), calls.call_time AS EVENT_TIMESTAMP,
    calls.sentiment_band AS SENTIMENT_BAND,
    picks.pick_ticker AS TICKER, picks.pick_company AS COMPANY_NAME, picks.pick AS PICK WITH SYNONYMS = ('top 5', 'bottom 5'),
    picks.as_of_date AS AS_OF_DATE, picks.model_version AS MODEL_VERSION,
    backtest.test_quarter AS TEST_QUARTER, backtest.backtest_version AS MODEL_VERSION
  )
  METRICS (
    calls.call_count AS COUNT(calls.sentiment_score) COMMENT = 'Number of scored earnings calls',
    calls.avg_sentiment AS AVG(calls.sentiment_score) COMMENT = 'Average analyst sentiment, 1 to 10',
    calls.avg_excess_return AS AVG(calls.excess_return_63d) COMMENT = 'Average return above the Dow over 63 trading days, a fraction',
    picks.avg_predicted_return AS AVG(picks.predicted_return_5d) COMMENT = 'Average predicted 5-day return, a fraction',
    backtest.avg_rank_ic AS AVG(backtest.rank_ic) COMMENT = 'Average rank IC across test quarters',
    backtest.avg_long_short AS AVG(backtest.long_short_5d) COMMENT = 'Average top-5 minus bottom-5 5-day return across test quarters'
  )
  COMMENT = 'Executive demo: Dow 30 earnings call sentiment, what followed, and the momentum model''s backtest and picks (real market data)';

-- ---------- Read-only for attendees, as 12d does ----------
GRANT USAGE ON SCHEMA BANKING_DEMO.MARKETS TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON SCHEMA BANKING_DEMO.ML TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON ALL TABLES IN SCHEMA BANKING_DEMO.MARKETS TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON ALL TABLES IN SCHEMA BANKING_DEMO.ML TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON ALL TABLES IN SCHEMA BANKING_DEMO.INSIGHTS TO ROLE HOL_PARTICIPANT;

SELECT 'Companies scored' AS WHAT, COUNT(*) AS N FROM BANKING_DEMO.INSIGHTS.DEMO_IB_SENTIMENT
UNION ALL SELECT 'Calls with a 63-day return', COUNT(*) FROM BANKING_DEMO.INSIGHTS.DEMO_IB_SENTIMENT_RETURNS
UNION ALL SELECT 'Model versions', COUNT(*) FROM BANKING_DEMO.INSIGHTS.DEMO_IB_MODEL_VERSIONS
UNION ALL SELECT 'Predictions', COUNT(*) FROM BANKING_DEMO.INSIGHTS.DEMO_IB_PICKS;
