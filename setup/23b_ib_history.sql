-- =====================================================
-- 23b: the prescored analyst sentiment history for IB1 (see setup/23_ib_seed.sql).
-- data/ib/sentiment_history.csv.gz was made once with setup/tools/ib_score_history.sql
-- (the IB1 prompt, every quarter before the live one). The loader copies data/ib/ into
-- @BANKING_HOL.MARKETS.IB_SEED first.
-- =====================================================
USE ROLE HOL_ADMIN;
USE SCHEMA BANKING_HOL.MARKETS;
CREATE OR REPLACE TABLE SENTIMENT_HISTORY (
    TICKER VARCHAR, EVENT_TIMESTAMP TIMESTAMP_NTZ, CALL_QUARTER DATE,
    SENTIMENT_SCORE NUMBER(2,0), ANALYST_COUNT NUMBER(4,0), SENTIMENT_REASON VARCHAR, SCORED_WITH VARCHAR
) COMMENT = 'Analyst sentiment (1-10) for every Dow 30 call before the live quarter, scored once with AI_COMPLETE and the IB1 prompt';
COPY INTO SENTIMENT_HISTORY FROM @IB_SEED/sentiment_history.csv.gz
  FILE_FORMAT = (TYPE = CSV SKIP_HEADER = 1 FIELD_OPTIONALLY_ENCLOSED_BY = '"' COMPRESSION = GZIP)
  ON_ERROR = ABORT_STATEMENT;

GRANT SELECT ON TABLE SENTIMENT_HISTORY TO ROLE HOL_PARTICIPANT;
