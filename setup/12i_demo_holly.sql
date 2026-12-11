-- =====================================================
-- BANKING HOL PACK - EXECUTIVE DEMO
-- STEP 12i: HOLLY, THE RESEARCH ASSISTANT (BANKING_DEMO.RESEARCH, EXEC)
--
-- The demo's own copy of IB4's research data and a demo Holly, so the "Holly" stop of the Investment
-- banking tour never reads lab objects at question time and works before any attendee has run IB4:
--   RESEARCH.SP500_COMPANIES, STOCK_PRICES, FX_RATES, SEC_FILINGS, SEC_FILING_CHUNKS,
--   RESEARCH.CALL_TRANSCRIPT_CHUNKS     copies of BANKING_HOL.MARKETS (setup/24_ib_research_seed.sql)
--   EXEC.DEMO_FILINGS_SEARCH, DEMO_TRANSCRIPTS_SEARCH   Cortex Search over the chunks (about 3 minutes)
--   EXEC.DEMO_SV_RESEARCH               the semantic view IB4 builds (same definition and verified queries)
--   EXEC.DEMO_HOLLY                     IB4's Holly without web search (an account-wide setting, and today's
--                                       news changes every day: a demo needs the same answer twice)
-- Based on "Holly - Financial Research Assistant with Snowflake CoWork" and holly-labs by Colm Moynihan.
-- The market data is real (Snowflake Public Data, listing GZTSZ290BV255), unlike the rest of the demo.
-- Needs setup/24_ib_research_seed.sql first (run it before a Rebuild on an account set up before IB4).
-- Runs after 12d as HOL_ADMIN. 12a drops the whole database on every Rebuild, so this script creates
-- everything it uses.
-- =====================================================
USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;

CREATE OR REPLACE SCHEMA BANKING_DEMO.RESEARCH COMMENT = 'Executive demo: copy of the IB4 research data (Snowflake Public Data)';
CREATE SCHEMA IF NOT EXISTS BANKING_DEMO.EXEC;

-- ---------- The data, copied ----------
CREATE TABLE BANKING_DEMO.RESEARCH.SP500_COMPANIES AS SELECT * FROM BANKING_HOL.MARKETS.SP500_COMPANIES;
CREATE TABLE BANKING_DEMO.RESEARCH.STOCK_PRICES AS SELECT * FROM BANKING_HOL.MARKETS.STOCK_PRICES;
CREATE TABLE BANKING_DEMO.RESEARCH.FX_RATES AS SELECT * FROM BANKING_HOL.MARKETS.FX_RATES;
CREATE TABLE BANKING_DEMO.RESEARCH.SEC_FILINGS AS
  SELECT TICKER, COMPANY_NAME, FILING_ID, FORM_TYPE, FILED_DATE, FISCAL_PERIOD, FISCAL_YEAR, ITEM_NUMBER, ITEM_TITLE, ITEM_CHARS
  FROM BANKING_HOL.MARKETS.SEC_FILINGS;
CREATE TABLE BANKING_DEMO.RESEARCH.SEC_FILING_CHUNKS AS SELECT * FROM BANKING_HOL.MARKETS.SEC_FILING_CHUNKS;
CREATE TABLE BANKING_DEMO.RESEARCH.CALL_TRANSCRIPT_CHUNKS AS SELECT * FROM BANKING_HOL.MARKETS.CALL_TRANSCRIPT_CHUNKS;
-- the stop's counts and the four stocks' chart (what the stop shows before anyone asks)
CREATE TABLE BANKING_DEMO.RESEARCH.CALL_TRANSCRIPTS AS
  SELECT TICKER, COMPANY_NAME, EVENT_TYPE, EVENT_DATE, FISCAL_PERIOD, FISCAL_YEAR, TRANSCRIPT_CHARS FROM BANKING_HOL.MARKETS.CALL_TRANSCRIPTS;

-- ---------- Search (indexed here, once per Rebuild) ----------
CREATE OR REPLACE CORTEX SEARCH SERVICE BANKING_DEMO.EXEC.DEMO_FILINGS_SEARCH
  ON CHUNK ATTRIBUTES TICKER, FORM_TYPE, FISCAL_YEAR, FISCAL_PERIOD
  WAREHOUSE = BANKING_WH TARGET_LAG = '7 days' EMBEDDING_MODEL = 'snowflake-arctic-embed-l-v2.0'
  COMMENT = 'Executive demo: SEC 10-K, 10-Q and 8-K text for NVDA, MSFT, AMZN and GOOGL'
AS SELECT CHUNK, TICKER, COMPANY_NAME, FORM_TYPE, FILED_DATE, FISCAL_PERIOD, FISCAL_YEAR, ITEM_NUMBER, ITEM_TITLE
   FROM BANKING_DEMO.RESEARCH.SEC_FILING_CHUNKS;

CREATE OR REPLACE CORTEX SEARCH SERVICE BANKING_DEMO.EXEC.DEMO_TRANSCRIPTS_SEARCH
  ON CHUNK ATTRIBUTES TICKER, EVENT_TYPE, FISCAL_YEAR, FISCAL_PERIOD
  WAREHOUSE = BANKING_WH TARGET_LAG = '7 days' EMBEDDING_MODEL = 'snowflake-arctic-embed-l-v2.0'
  COMMENT = 'Executive demo: earnings call, conference and briefing transcripts for NVDA, MSFT, AMZN and GOOGL'
AS SELECT CHUNK, TICKER, COMPANY_NAME, EVENT_TYPE, EVENT_DATE, FISCAL_PERIOD, FISCAL_YEAR
   FROM BANKING_DEMO.RESEARCH.CALL_TRANSCRIPT_CHUNKS;

-- ---------- The semantic view and the agent ----------
CREATE OR REPLACE SEMANTIC VIEW BANKING_DEMO.EXEC.DEMO_SV_RESEARCH
  TABLES (
    companies AS BANKING_DEMO.RESEARCH.SP500_COMPANIES PRIMARY KEY (SYMBOL)
      WITH SYNONYMS = ('S&P 500', 'index constituents') COMMENT = 'S&P 500 constituents as of March 2026',
    prices AS BANKING_DEMO.RESEARCH.STOCK_PRICES PRIMARY KEY (TICKER, DATE)
      COMMENT = 'Daily split-adjusted prices since 2024 for every S&P 500 stock',
    fx AS BANKING_DEMO.RESEARCH.FX_RATES PRIMARY KEY (BASE_CURRENCY_ID, QUOTE_CURRENCY_ID, DATE)
      WITH SYNONYMS = ('exchange rates', 'currencies') COMMENT = 'Daily exchange rates since 2024 among USD, EUR, GBP, JPY, CHF, CAD and AUD',
    filings AS BANKING_DEMO.RESEARCH.SEC_FILINGS
      COMMENT = 'SEC 10-K, 10-Q and 8-K filing items since 2025 for NVDA, MSFT, AMZN and GOOGL, one row per item'
  )
  RELATIONSHIPS (
    prices_to_companies AS prices (TICKER) REFERENCES companies,
    filings_to_companies AS filings (TICKER) REFERENCES companies
  )
  FACTS (
    prices.close_price AS CLOSE_PRICE COMMENT = 'Split-adjusted closing price in US dollars',
    prices.open_price AS OPEN_PRICE COMMENT = 'Split-adjusted opening price',
    prices.high_price AS HIGH_PRICE COMMENT = 'Split-adjusted daily high',
    prices.low_price AS LOW_PRICE COMMENT = 'Split-adjusted daily low',
    prices.volume AS VOLUME COMMENT = 'Shares traded (Nasdaq-reported)',
    fx.rate AS VALUE COMMENT = 'Units of the quote currency per one unit of the base currency',
    filings.item_chars AS ITEM_CHARS COMMENT = 'Length of the filing item in characters'
  )
  DIMENSIONS (
    companies.symbol AS SYMBOL WITH SYNONYMS = ('ticker', 'stock') COMMENT = 'Ticker symbol',
    companies.company_name AS COMPANY_NAME WITH SYNONYMS = ('company', 'name') COMMENT = 'Company name',
    companies.sector AS SECTOR COMMENT = 'GICS sector, for example Energy or Information Technology',
    companies.industry AS INDUSTRY COMMENT = 'GICS sub-industry, for example Semiconductors',
    companies.headquarters AS HEADQUARTERS COMMENT = 'Head office location',
    companies.date_added AS DATE_ADDED COMMENT = 'Date the company joined the S&P 500',
    companies.founded AS FOUNDED COMMENT = 'Year founded',
    prices.ticker AS TICKER COMMENT = 'Ticker of the price row',
    prices.trade_date AS DATE WITH SYNONYMS = ('date', 'trading day') COMMENT = 'Trading day',
    fx.base_currency AS BASE_CURRENCY_ID COMMENT = 'Currency being priced, for example EUR',
    fx.quote_currency AS QUOTE_CURRENCY_ID COMMENT = 'Currency the price is in, for example USD',
    fx.rate_date AS DATE COMMENT = 'Date of the exchange rate',
    filings.filing_ticker AS TICKER COMMENT = 'Ticker of the filing company',
    filings.form_type AS FORM_TYPE WITH SYNONYMS = ('filing type', 'form')
      COMMENT = '10-K annual report, 10-Q quarterly report or 8-K current event',
    filings.filed_date AS FILED_DATE COMMENT = 'Date the filing was submitted to the SEC',
    filings.fiscal_period AS FISCAL_PERIOD COMMENT = 'Fiscal period of the filing (Q1 to Q4)',
    filings.fiscal_year AS FISCAL_YEAR COMMENT = 'Fiscal year of the filing',
    filings.item_title AS ITEM_TITLE COMMENT = 'Section of the filing, for example Risk Factors'
  )
  METRICS (
    prices.avg_close AS AVG(prices.close_price) COMMENT = 'Average closing price',
    prices.latest_close AS MAX_BY(prices.close_price, prices.trade_date) COMMENT = 'Closing price on the latest trading day in the selection',
    prices.total_volume AS SUM(prices.volume) COMMENT = 'Total shares traded',
    fx.avg_rate AS AVG(fx.rate) COMMENT = 'Average exchange rate',
    fx.latest_rate AS MAX_BY(fx.rate, fx.rate_date) COMMENT = 'Exchange rate on the latest date in the selection',
    filings.filing_count AS COUNT(DISTINCT filings.FILING_ID) COMMENT = 'Number of distinct filings',
    filings.item_count AS COUNT(*) COMMENT = 'Number of filing items',
    companies.company_count AS COUNT(companies.symbol) COMMENT = 'Number of companies'
  )
  COMMENT = 'IB4: prices, exchange rates, S&P 500 membership and SEC filing counts for Holly'
  AI_SQL_GENERATION 'For any share price use the closing price (close_price). For charts return daily rows: do not average or truncate to weeks. The latest data is from September 2026, so "last 6 months" means the 6 months before the latest date in the data, not before today.'
  AI_VERIFIED_QUERIES (
    sp500_membership AS (
      QUESTION 'Are Nvidia, Microsoft, Amazon and Google in the S&P 500?'
      SQL 'SELECT symbol, company_name, sector, date_added FROM __companies WHERE symbol IN (''NVDA'', ''MSFT'', ''AMZN'', ''GOOGL'') ORDER BY symbol'
    ),
    oil_and_gas AS (
      QUESTION 'Which oil and gas companies are in the S&P 500?'
      SQL 'SELECT symbol, company_name, industry FROM __companies WHERE sector = ''Energy'' ORDER BY company_name'
    ),
    semiconductors AS (
      QUESTION 'Which companies in the S&P 500 are in the semiconductor industry?'
      SQL 'SELECT symbol, company_name, industry FROM __companies WHERE industry ILIKE ''%semiconductor%'' ORDER BY company_name'
    ),
    latest_nvda_price AS (
      QUESTION 'What is the latest share price of NVIDIA?'
      SQL 'SELECT ticker, trade_date, close_price AS share_price FROM __prices WHERE ticker = ''NVDA'' ORDER BY trade_date DESC LIMIT 1'
    ),
    month_end_close AS (
      QUESTION 'Show the month-end closing price of NVDA, MSFT, AMZN and GOOGL over the last 12 months'
      SQL 'SELECT ticker, DATE_TRUNC(''month'', trade_date) AS month, MAX_BY(close_price, trade_date) AS month_end_close FROM __prices WHERE ticker IN (''NVDA'', ''MSFT'', ''AMZN'', ''GOOGL'') AND trade_date >= DATEADD(''month'', -12, (SELECT MAX(trade_date) FROM __prices)) GROUP BY ticker, month ORDER BY month, ticker'
    ),
    top_performers_3m AS (
      QUESTION 'What are the top 5 best performing stocks over the last 3 months?'
      SQL 'WITH w AS (SELECT ticker, MIN_BY(close_price, trade_date) AS start_price, MAX_BY(close_price, trade_date) AS end_price FROM __prices WHERE trade_date >= DATEADD(''month'', -3, (SELECT MAX(trade_date) FROM __prices)) GROUP BY ticker) SELECT ticker, start_price, end_price, ROUND((end_price / start_price - 1) * 100, 1) AS pct_change FROM w ORDER BY pct_change DESC LIMIT 5'
    ),
    eur_usd_now AS (
      QUESTION 'What is the current EUR/USD exchange rate?'
      SQL 'SELECT base_currency, quote_currency, rate_date, rate FROM __fx WHERE base_currency = ''EUR'' AND quote_currency = ''USD'' ORDER BY rate_date DESC LIMIT 1'
    ),
    usd_gbp_12m AS (
      QUESTION 'Chart the USD to GBP exchange rate over the last 12 months'
      SQL 'SELECT rate_date, rate FROM __fx WHERE base_currency = ''USD'' AND quote_currency = ''GBP'' AND rate_date >= DATEADD(''month'', -12, (SELECT MAX(rate_date) FROM __fx)) ORDER BY rate_date'
    ),
    filings_by_type AS (
      QUESTION 'How many SEC filings has each company made by filing type since 2025?'
      SQL 'SELECT filing_ticker, form_type, COUNT(DISTINCT filing_id) AS filings FROM __filings GROUP BY filing_ticker, form_type ORDER BY filing_ticker, form_type'
    )
  );

CREATE OR REPLACE AGENT BANKING_DEMO.EXEC.DEMO_HOLLY
  COMMENT = 'Executive demo: Holly, a research assistant over prices, FX, SEC filings and call transcripts (after the Holly quickstart and holly-labs by Colm Moynihan). Demo only, not part of the lab.'
  PROFILE = '{"display_name": "Holly", "color": "blue"}'
  FROM SPECIFICATION
  $$
  models:
    orchestration: auto
  instructions:
    response: >
      Lead with the answer. Always give the currency, the date and the units. Use a table for three or more
      items. Use smooth lines for time series and state the period and how fresh the data is. Cite the form
      type and filing date for anything from an SEC filing, and the event and date for a call. Be accurate
      with numbers and never guess. This is research, not investment advice.
    orchestration: >
      You are Holly, a financial research agent for an investment bank's equity desk. Ground every answer in
      data. Route each question to the right tool.
      PRICES (price, chart, trend, performance, top performers, comparison): ResearchAnalyst, closing prices.
      S&P 500 MEMBERSHIP (is X in the index, sector, industry, when added): ResearchAnalyst.
      EXCHANGE RATES (EUR/USD, GBP, currency charts): ResearchAnalyst.
      FILINGS (10-K, 10-Q, 8-K, risk factors, what a filing said): FilingsSearch, filtered by TICKER.
      CALLS (what management or the CEO said, guidance, analyst questions): TranscriptsSearch, filtered by TICKER.
      Alphabet is GOOGL. Search covers NVDA, MSFT, AMZN and GOOGL only: say so for any other company.
      Combine tools for a rounded view. For a price in another currency, use the price and the rate.
      For "why did X move?", use ResearchAnalyst for the move and TranscriptsSearch for what management said. To compare companies' filings or calls, search once per company.
      After retrieving data for a plot or chart, always call data_to_chart.
      The price and rate data end in September 2026: say so rather than presenting them as live.
      Prefer the lab's own data over the web.
      Never recommend buying or selling: summarise the evidence for and against.
    sample_questions:
      - question: "Plot the closing price of NVDA, MSFT, AMZN and GOOGL over the last 6 months"
      - question: "Compare the 12-month percentage return of NVIDIA, Microsoft, Amazon and Google in a table"
      - question: "What are the top 5 best performing stocks over the last 3 months?"
      - question: "Which companies in the S&P 500 are in the semiconductor industry?"
      - question: "Chart the EUR/USD exchange rate over the last 12 months"
      - question: "Summarise NVIDIA's most recent 8-K filing"
      - question: "What did Microsoft's latest 10-K say about AI and Azure revenue growth?"
      - question: "What did Jensen Huang say about data centre demand on NVIDIA's latest earnings call?"
      - question: "What guidance did Amazon give for AWS in their latest earnings call?"
  tools:
    - tool_spec:
        type: cortex_analyst_text_to_sql
        name: ResearchAnalyst
        description: Daily split-adjusted prices since 2024 for every S&P 500 stock, S&P 500 constituents with sector and industry, daily exchange rates among seven currencies, and counts of SEC filings by company, form type and date.
    - tool_spec:
        type: cortex_search
        name: FilingsSearch
        description: Full text of SEC 10-K, 10-Q and 8-K filings since 2025 for NVDA, MSFT, AMZN and GOOGL. Each result starts with the company, form, filing date and section.
    - tool_spec:
        type: cortex_search
        name: TranscriptsSearch
        description: Transcripts of earnings calls, conferences and briefings since 2025 for NVDA, MSFT, AMZN and GOOGL. Each result starts with the company, event and date.
    - tool_spec:
        type: data_to_chart
        name: data_to_chart
        description: Charts from query results.
  tool_resources:
    ResearchAnalyst:
      semantic_view: BANKING_DEMO.EXEC.DEMO_SV_RESEARCH
      execution_environment:
        type: warehouse
        warehouse: BANKING_WH
      query_timeout: 120
    FilingsSearch:
      name: BANKING_DEMO.EXEC.DEMO_FILINGS_SEARCH
      max_results: 8
      title_column: TICKER
    TranscriptsSearch:
      name: BANKING_DEMO.EXEC.DEMO_TRANSCRIPTS_SEARCH
      max_results: 8
      title_column: TICKER
  $$;


GRANT USAGE ON SCHEMA BANKING_DEMO.RESEARCH TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON ALL TABLES IN SCHEMA BANKING_DEMO.RESEARCH TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON CORTEX SEARCH SERVICE BANKING_DEMO.EXEC.DEMO_FILINGS_SEARCH TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON CORTEX SEARCH SERVICE BANKING_DEMO.EXEC.DEMO_TRANSCRIPTS_SEARCH TO ROLE HOL_PARTICIPANT;
