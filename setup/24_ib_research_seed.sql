-- =====================================================
-- 24: Investment Banking research data for IB4 (Holly), from Snowflake Public Data (Free).
--
-- Based on the quickstart "Holly - Financial Research Assistant with Snowflake CoWork"
-- by Colm Moynihan (https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/,
-- Snowflake-Labs/sfquickstarts, Apache 2.0). Holly loads every S&P 500 company from the paid
-- listing; here it is four AI stocks (NVDA, MSFT, AMZN, GOOGL) from the free listing the pack
-- already installs, so the search indexes build once per account in minutes.
--
-- Shared and read-only. Attendees build the semantic view and the HOLLY agent in ANALYTICS and
-- AGENTS (LAB_<USER> in a multi-user account); the two search services below are built here,
-- once, because 150 attendees each indexing 30 million characters would be 150 identical builds.
--
--   SP500_COMPANIES        503 constituents (March 2026, from the quickstart), from data/ib/
--   STOCK_PRICES           daily split-adjusted open, high, low, close and volume since 2024,
--                          for every S&P 500 stock
--   FX_RATES               daily rates among 7 currencies (USD, EUR, GBP, JPY, CHF, CAD, AUD)
--   SEC_FILINGS            every 10-K, 10-Q and 8-K item the four stocks filed since 2025
--   SEC_FILING_CHUNKS      the filing text in about 2,000-character chunks, each starting with
--                          the company, form, date and item so a result says where it came from
--   CALL_TRANSCRIPTS       their earnings calls, conferences and briefings since 2025 (one per event)
--   CALL_TRANSCRIPT_CHUNKS the transcripts chunked the same way
--   IB_FILINGS_SEARCH      Cortex Search over SEC_FILING_CHUNKS
--   IB_TRANSCRIPTS_SEARCH  Cortex Search over CALL_TRANSCRIPT_CHUNKS
-- Needs SNOWFLAKE_PUBLIC_DATA_FREE (setup/00_admin_provision.sql 0.5b), MARKETS and its IB_SEED
-- stage (setup/23_ib_seed.sql), and data/ib/ copied to the stage (the loader's copy row).
-- =====================================================
USE ROLE HOL_ADMIN;
USE SCHEMA BANKING_HOL.MARKETS;

CREATE OR REPLACE TABLE RESEARCH_STOCKS (TICKER VARCHAR, TRANSCRIPT_TICKER VARCHAR, COMPANY_NAME VARCHAR, CIK VARCHAR)
  COMMENT = 'The four AI stocks IB4 researches. Alphabet''s transcripts are filed under GOOG';
INSERT INTO RESEARCH_STOCKS VALUES
  ('NVDA', 'NVDA', 'NVIDIA', '0001045810'), ('MSFT', 'MSFT', 'Microsoft', '0000789019'),
  ('AMZN', 'AMZN', 'Amazon', '0001018724'), ('GOOGL', 'GOOG', 'Alphabet', '0001652044');

CREATE OR REPLACE TABLE SP500_COMPANIES (
    SYMBOL VARCHAR, COMPANY_NAME VARCHAR, SECTOR VARCHAR, INDUSTRY VARCHAR,
    HEADQUARTERS VARCHAR, DATE_ADDED DATE, CIK VARCHAR, FOUNDED VARCHAR
) COMMENT = 'S&P 500 constituents as of March 2026 (503 rows, from the Holly quickstart)';
COPY INTO SP500_COMPANIES FROM @IB_SEED/sp500_companies.csv
  FILE_FORMAT = (TYPE = CSV SKIP_HEADER = 1 FIELD_OPTIONALLY_ENCLOSED_BY = '"' EMPTY_FIELD_AS_NULL = TRUE)
  ON_ERROR = ABORT_STATEMENT;

CREATE OR REPLACE TABLE STOCK_PRICES
  COMMENT = 'Daily split-adjusted prices since 2024 for every S&P 500 stock (Snowflake Public Data). Volume is Nasdaq-reported'
AS
SELECT TICKER, DATE,
       MAX(IFF(VARIABLE = 'pre-market_open_adjusted', VALUE, NULL))   AS OPEN_PRICE,
       MAX(IFF(VARIABLE = 'all-day_high_adjusted', VALUE, NULL))      AS HIGH_PRICE,
       MAX(IFF(VARIABLE = 'all-day_low_adjusted', VALUE, NULL))       AS LOW_PRICE,
       MAX(IFF(VARIABLE = 'post-market_close_adjusted', VALUE, NULL)) AS CLOSE_PRICE,
       MAX(IFF(VARIABLE = 'nasdaq_volume', VALUE, NULL))              AS VOLUME
FROM SNOWFLAKE_PUBLIC_DATA_FREE.PUBLIC_DATA_FREE.STOCK_PRICE_TIMESERIES
WHERE TICKER IN (SELECT SYMBOL FROM SP500_COMPANIES)
  AND DATE >= '2024-01-01'
  AND VARIABLE IN ('pre-market_open_adjusted', 'all-day_high_adjusted', 'all-day_low_adjusted', 'post-market_close_adjusted', 'nasdaq_volume')
GROUP BY TICKER, DATE
HAVING CLOSE_PRICE IS NOT NULL;

CREATE OR REPLACE TABLE FX_RATES
  COMMENT = 'Daily exchange rates since 2024 among USD, EUR, GBP, JPY, CHF, CAD and AUD (Snowflake Public Data); VALUE is units of the quote currency per unit of the base'
AS
SELECT BASE_CURRENCY_ID, QUOTE_CURRENCY_ID, BASE_CURRENCY_NAME, QUOTE_CURRENCY_NAME, DATE, VALUE
FROM SNOWFLAKE_PUBLIC_DATA_FREE.PUBLIC_DATA_FREE.FX_RATES_TIMESERIES
WHERE BASE_CURRENCY_ID IN ('USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD')
  AND QUOTE_CURRENCY_ID IN ('USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD')
  AND BASE_CURRENCY_ID <> QUOTE_CURRENCY_ID AND DATE >= '2024-01-01' AND VALUE IS NOT NULL;

CREATE OR REPLACE TABLE SEC_FILINGS
  COMMENT = 'Every 10-K, 10-Q and 8-K item filed by NVDA, MSFT, AMZN and GOOGL since 2025 (SEC EDGAR via Snowflake Public Data)'
AS
SELECT s.TICKER, s.COMPANY_NAME, r.ADSH AS FILING_ID, r.FORM_TYPE, r.FILED_DATE,
       NULLIF(TO_VARCHAR(r.FISCAL_PERIOD), 'None') AS FISCAL_PERIOD, NULLIF(TO_VARCHAR(r.FISCAL_YEAR), 'None') AS FISCAL_YEAR,
       a.ITEM_NUMBER, a.ITEM_TITLE, a.PLAINTEXT_CONTENT AS ITEM_TEXT, LENGTH(a.PLAINTEXT_CONTENT) AS ITEM_CHARS
FROM SNOWFLAKE_PUBLIC_DATA_FREE.PUBLIC_DATA_FREE.SEC_CORPORATE_REPORT_ITEM_ATTRIBUTES a
JOIN SNOWFLAKE_PUBLIC_DATA_FREE.PUBLIC_DATA_FREE.SEC_CORPORATE_REPORT_INDEX r ON a.ADSH = r.ADSH
JOIN RESEARCH_STOCKS s ON LPAD(r.CIK, 10, '0') = s.CIK
WHERE r.FILED_DATE >= '2025-01-01' AND r.FORM_TYPE IN ('10-K', '10-Q', '8-K')
  AND a.PLAINTEXT_CONTENT IS NOT NULL;

CREATE OR REPLACE TABLE SEC_FILING_CHUNKS
  COMMENT = 'SEC_FILINGS text in about 2,000-character chunks; each chunk starts with company, form, date and item'
AS
SELECT f.TICKER, f.COMPANY_NAME, f.FILING_ID, f.FORM_TYPE, f.FILED_DATE, f.FISCAL_PERIOD, f.FISCAL_YEAR,
       f.ITEM_NUMBER, f.ITEM_TITLE, c.index AS CHUNK_NO,
       f.COMPANY_NAME || ' (' || f.TICKER || ') ' || f.FORM_TYPE || ' filed ' || TO_VARCHAR(f.FILED_DATE)
         || COALESCE(', ' || f.FISCAL_PERIOD || ' ' || f.FISCAL_YEAR, '')
         || COALESCE(', item ' || f.ITEM_NUMBER, '') || COALESCE(' ' || f.ITEM_TITLE, '') || ': ' || c.value::VARCHAR AS CHUNK
FROM SEC_FILINGS f,
     LATERAL FLATTEN(SNOWFLAKE.CORTEX.SPLIT_TEXT_RECURSIVE_CHARACTER(f.ITEM_TEXT, 'none', 2000, 200)) c;

CREATE OR REPLACE TABLE CALL_TRANSCRIPTS
  COMMENT = 'Earnings calls, conferences and briefings for NVDA, MSFT, AMZN and GOOGL since 2025, one row per event (Snowflake Public Data)'
AS
SELECT s.TICKER, s.COMPANY_NAME, t.EVENT_TYPE, t.EVENT_TIMESTAMP, t.EVENT_TIMESTAMP::DATE AS EVENT_DATE,
       -- the source writes 'None' for a conference with no fiscal period
       NULLIF(TO_VARCHAR(t.FISCAL_PERIOD), 'None') AS FISCAL_PERIOD, NULLIF(TO_VARCHAR(t.FISCAL_YEAR), 'None') AS FISCAL_YEAR,
       t.TRANSCRIPT:text::VARCHAR AS TRANSCRIPT_TEXT,
       LENGTH(t.TRANSCRIPT:text::VARCHAR) AS TRANSCRIPT_CHARS
FROM SNOWFLAKE_PUBLIC_DATA_FREE.PUBLIC_DATA_FREE.COMPANY_EVENT_TRANSCRIPT_ATTRIBUTES t
JOIN RESEARCH_STOCKS s ON s.TRANSCRIPT_TICKER = t.PRIMARY_TICKER
WHERE t.EVENT_TIMESTAMP >= '2025-01-01' AND t.TRANSCRIPT:text IS NOT NULL
-- one version per event: the speaker-annotated one where there is one, earliest first
QUALIFY ROW_NUMBER() OVER (PARTITION BY t.PRIMARY_TICKER, t.EVENT_TIMESTAMP, t.EVENT_TYPE
                           ORDER BY IFF(t.TRANSCRIPT_TYPE = 'SPEAKERS_ANNOTATED', 0, 1), t.CREATED_AT) = 1;

CREATE OR REPLACE TABLE CALL_TRANSCRIPT_CHUNKS
  COMMENT = 'CALL_TRANSCRIPTS in about 2,000-character chunks; each chunk starts with company, event and date'
AS
SELECT t.TICKER, t.COMPANY_NAME, t.EVENT_TYPE, t.EVENT_DATE, t.FISCAL_PERIOD, t.FISCAL_YEAR, c.index AS CHUNK_NO,
       t.COMPANY_NAME || ' (' || t.TICKER || ') ' || t.EVENT_TYPE || ' on ' || TO_VARCHAR(t.EVENT_DATE)
         || COALESCE(', ' || t.FISCAL_PERIOD || ' ' || t.FISCAL_YEAR, '') || ': ' || c.value::VARCHAR AS CHUNK
FROM CALL_TRANSCRIPTS t,
     LATERAL FLATTEN(SNOWFLAKE.CORTEX.SPLIT_TEXT_RECURSIVE_CHARACTER(t.TRANSCRIPT_TEXT, 'none', 2000, 200)) c;

-- The data doesn't change after provisioning, so a long lag keeps refreshes away
CREATE OR REPLACE CORTEX SEARCH SERVICE IB_FILINGS_SEARCH
  ON CHUNK
  ATTRIBUTES TICKER, FORM_TYPE, FISCAL_YEAR, FISCAL_PERIOD
  WAREHOUSE = BANKING_WH
  TARGET_LAG = '7 days'
  EMBEDDING_MODEL = 'snowflake-arctic-embed-l-v2.0'
  COMMENT = 'IB4: SEC 10-K, 10-Q and 8-K text for NVDA, MSFT, AMZN and GOOGL since 2025'
AS SELECT CHUNK, TICKER, COMPANY_NAME, FORM_TYPE, FILED_DATE, FISCAL_PERIOD, FISCAL_YEAR, ITEM_NUMBER, ITEM_TITLE
   FROM SEC_FILING_CHUNKS;

CREATE OR REPLACE CORTEX SEARCH SERVICE IB_TRANSCRIPTS_SEARCH
  ON CHUNK
  ATTRIBUTES TICKER, EVENT_TYPE, FISCAL_YEAR, FISCAL_PERIOD
  WAREHOUSE = BANKING_WH
  TARGET_LAG = '7 days'
  EMBEDDING_MODEL = 'snowflake-arctic-embed-l-v2.0'
  COMMENT = 'IB4: earnings call, conference and briefing transcripts for NVDA, MSFT, AMZN and GOOGL since 2025'
AS SELECT CHUNK, TICKER, COMPANY_NAME, EVENT_TYPE, EVENT_DATE, FISCAL_PERIOD, FISCAL_YEAR
   FROM CALL_TRANSCRIPT_CHUNKS;

GRANT SELECT ON ALL TABLES IN SCHEMA BANKING_HOL.MARKETS TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON CORTEX SEARCH SERVICE IB_FILINGS_SEARCH TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON CORTEX SEARCH SERVICE IB_TRANSCRIPTS_SEARCH TO ROLE HOL_PARTICIPANT;
