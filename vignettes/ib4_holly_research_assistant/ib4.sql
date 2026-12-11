-- =====================================================
-- IB4: Holly, a research assistant in Snowflake CoWork - answer key
-- Standalone BANKING_HOL form: in a multi-user account the Lab Companion rewrites ANALYTICS and
-- AGENTS to your own LAB_<USER> database. MARKETS (the data and both search services) is shared.
--
-- Based on "Holly - Financial Research Assistant with Snowflake CoWork" by Colm Moynihan
-- https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/
-- and his holly-labs https://github.com/sfc-gh-cmoynihan/holly-labs (agent instructions, sample
-- questions and verified queries adapted).
-- =====================================================
USE WAREHOUSE BANKING_WH;

-- 1. What's ready: the research data and the two shared search services
SELECT 'SP500_COMPANIES' AS T, COUNT(*) AS N FROM BANKING_HOL.MARKETS.SP500_COMPANIES
UNION ALL SELECT 'STOCK_PRICES', COUNT(*) FROM BANKING_HOL.MARKETS.STOCK_PRICES
UNION ALL SELECT 'FX_RATES', COUNT(*) FROM BANKING_HOL.MARKETS.FX_RATES
UNION ALL SELECT 'SEC_FILINGS', COUNT(*) FROM BANKING_HOL.MARKETS.SEC_FILINGS
UNION ALL SELECT 'CALL_TRANSCRIPTS', COUNT(*) FROM BANKING_HOL.MARKETS.CALL_TRANSCRIPTS;

SELECT PARSE_JSON(SNOWFLAKE.CORTEX.SEARCH_PREVIEW('BANKING_HOL.MARKETS.IB_FILINGS_SEARCH',
  '{"query": "export controls on data centre chips sold to China", "columns": ["TICKER", "FORM_TYPE", "FILED_DATE", "CHUNK"],
    "filter": {"@eq": {"TICKER": "NVDA"}}, "limit": 3}')):results AS RESULTS;

-- 2. One semantic view for Holly's structured questions: prices, S&P 500 membership, exchange rates
--    and filing counts, with verified queries for the questions the desk asks most
CREATE OR REPLACE SEMANTIC VIEW BANKING_HOL.ANALYTICS.SV_IB_RESEARCH
  TABLES (
    companies AS BANKING_HOL.MARKETS.SP500_COMPANIES PRIMARY KEY (SYMBOL)
      WITH SYNONYMS = ('S&P 500', 'index constituents') COMMENT = 'S&P 500 constituents as of March 2026',
    prices AS BANKING_HOL.MARKETS.STOCK_PRICES PRIMARY KEY (TICKER, DATE)
      COMMENT = 'Daily split-adjusted prices since 2024 for every S&P 500 stock',
    fx AS BANKING_HOL.MARKETS.FX_RATES PRIMARY KEY (BASE_CURRENCY_ID, QUOTE_CURRENCY_ID, DATE)
      WITH SYNONYMS = ('exchange rates', 'currencies') COMMENT = 'Daily exchange rates since 2024 among USD, EUR, GBP, JPY, CHF, CAD and AUD',
    filings AS BANKING_HOL.MARKETS.SEC_FILINGS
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

SELECT * FROM SEMANTIC_VIEW(BANKING_HOL.ANALYTICS.SV_IB_RESEARCH
  DIMENSIONS filings.filing_ticker, filings.form_type METRICS filings.filing_count) ORDER BY 1, 2;

-- 3. Holly: prices, rates and membership; search over filings and calls; the web for today's news; charts
CREATE OR REPLACE AGENT BANKING_HOL.AGENTS.HOLLY
  COMMENT = 'Banking HOL IB4 - research assistant over prices, FX, SEC filings, call transcripts and the web (after the Holly quickstart and holly-labs by Colm Moynihan)'
  PROFILE = '{"display_name": "Holly", "avatar": "robot", "color": "blue"}'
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
      NEWS or TODAY (live price, what is moving a stock now): WebSearch.
      Alphabet is GOOGL. Search covers NVDA, MSFT, AMZN and GOOGL only: say so for any other company.
      Combine tools for a rounded view. For a price in another currency, use the price and the rate.
      For "why did X move?", use ResearchAnalyst for the move, TranscriptsSearch for what management said and
      WebSearch for news. To compare companies' filings or calls, search once per company.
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
      - question: "What is the latest news about NVIDIA?"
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
        type: web_search
        name: WebSearch
        description: Search the web for news and live quotes the lab's data does not have.
    - tool_spec:
        type: data_to_chart
        name: data_to_chart
        description: Charts from query results.
  tool_resources:
    ResearchAnalyst:
      semantic_view: BANKING_HOL.ANALYTICS.SV_IB_RESEARCH
      execution_environment:
        type: warehouse
        warehouse: BANKING_WH
      query_timeout: 120
    FilingsSearch:
      name: BANKING_HOL.MARKETS.IB_FILINGS_SEARCH
      max_results: 8
      title_column: TICKER
    TranscriptsSearch:
      name: BANKING_HOL.MARKETS.IB_TRANSCRIPTS_SEARCH
      max_results: 8
      title_column: TICKER
  $$;

-- 4. Ask Holly without the UI (the same agent CoWork uses)
SELECT TRY_PARSE_JSON(SNOWFLAKE.CORTEX.DATA_AGENT_RUN('BANKING_HOL.AGENTS.HOLLY',
  $${"messages": [{"role": "user", "content": [{"type": "text", "text": "Which companies in the S&P 500 are in the semiconductor industry?"}]}]}$$)):content AS ANSWER;
