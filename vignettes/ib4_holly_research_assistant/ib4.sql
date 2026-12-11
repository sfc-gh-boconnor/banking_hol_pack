-- =====================================================
-- IB4: Holly, a research assistant in Snowflake CoWork - answer key
-- Standalone BANKING_HOL form: in a multi-user account the Lab Companion rewrites ANALYTICS and
-- AGENTS to your own LAB_<USER> database. MARKETS (the data and both search services) is shared.
--
-- Based on "Holly - Financial Research Assistant with Snowflake CoWork" by Colm Moynihan
-- https://www.snowflake.com/en/developers/guides/holly-financial-research-assistant/
-- =====================================================
USE WAREHOUSE BANKING_WH;

-- 1. What's ready: the research data and the two shared search services
SELECT 'STOCK_PRICES' AS T, COUNT(*) AS N FROM BANKING_HOL.MARKETS.STOCK_PRICES
UNION ALL SELECT 'SP500_COMPANIES', COUNT(*) FROM BANKING_HOL.MARKETS.SP500_COMPANIES
UNION ALL SELECT 'SEC_FILINGS', COUNT(*) FROM BANKING_HOL.MARKETS.SEC_FILINGS
UNION ALL SELECT 'CALL_TRANSCRIPTS', COUNT(*) FROM BANKING_HOL.MARKETS.CALL_TRANSCRIPTS;

SELECT PARSE_JSON(SNOWFLAKE.CORTEX.SEARCH_PREVIEW('BANKING_HOL.MARKETS.IB_FILINGS_SEARCH',
  '{"query": "export controls on data centre chips sold to China", "columns": ["TICKER", "FORM_TYPE", "FILED_DATE", "CHUNK"],
    "filter": {"@eq": {"TICKER": "NVDA"}}, "limit": 3}')):results AS RESULTS;

-- 2. One semantic view for Holly's structured questions: prices, S&P 500 membership and filing counts,
--    with verified queries for the questions the desk asks most
CREATE OR REPLACE SEMANTIC VIEW BANKING_HOL.ANALYTICS.SV_IB_RESEARCH
  TABLES (
    companies AS BANKING_HOL.MARKETS.SP500_COMPANIES PRIMARY KEY (SYMBOL)
      WITH SYNONYMS = ('S&P 500', 'index constituents') COMMENT = 'S&P 500 constituents as of March 2026',
    prices AS BANKING_HOL.MARKETS.STOCK_PRICES PRIMARY KEY (TICKER, DATE)
      COMMENT = 'Daily split-adjusted prices since 2024 for the Dow 30 and Alphabet',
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
    filings.item_chars AS ITEM_CHARS COMMENT = 'Length of the filing item in characters'
  )
  DIMENSIONS (
    companies.symbol AS SYMBOL WITH SYNONYMS = ('ticker', 'stock') COMMENT = 'Ticker symbol',
    companies.company_name AS COMPANY_NAME WITH SYNONYMS = ('company', 'name') COMMENT = 'Company name',
    companies.sector AS SECTOR COMMENT = 'GICS sector',
    companies.industry AS INDUSTRY COMMENT = 'GICS sub-industry',
    companies.headquarters AS HEADQUARTERS COMMENT = 'Head office location',
    companies.date_added AS DATE_ADDED COMMENT = 'Date the company joined the S&P 500',
    companies.founded AS FOUNDED COMMENT = 'Year founded',
    prices.ticker AS TICKER COMMENT = 'Ticker of the price row',
    prices.trade_date AS DATE WITH SYNONYMS = ('date', 'trading day') COMMENT = 'Trading day',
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
    filings.filing_count AS COUNT(DISTINCT filings.FILING_ID) COMMENT = 'Number of distinct filings',
    filings.item_count AS COUNT(*) COMMENT = 'Number of filing items',
    companies.company_count AS COUNT(companies.symbol) COMMENT = 'Number of companies'
  )
  COMMENT = 'IB4: prices, S&P 500 membership and SEC filing counts for Holly'
  AI_VERIFIED_QUERIES (
    sp500_membership AS (
      QUESTION 'Are Nvidia, Microsoft, Amazon and Google in the S&P 500?'
      SQL 'SELECT symbol, company_name, sector, date_added FROM __companies WHERE symbol IN (''NVDA'', ''MSFT'', ''AMZN'', ''GOOGL'') ORDER BY symbol'
    ),
    filings_by_type AS (
      QUESTION 'How many SEC filings has each company made by filing type since 2025?'
      SQL 'SELECT filing_ticker, form_type, COUNT(DISTINCT filing_id) AS filings FROM __filings GROUP BY filing_ticker, form_type ORDER BY filing_ticker, form_type'
    ),
    month_end_close AS (
      QUESTION 'Show the month-end closing price of NVDA, MSFT, AMZN and GOOGL over the last 12 months'
      SQL 'SELECT ticker, DATE_TRUNC(''month'', trade_date) AS month, MAX_BY(close_price, trade_date) AS month_end_close FROM __prices WHERE ticker IN (''NVDA'', ''MSFT'', ''AMZN'', ''GOOGL'') AND trade_date >= DATEADD(''month'', -12, (SELECT MAX(trade_date) FROM __prices)) GROUP BY ticker, month ORDER BY month, ticker'
    )
  );

SELECT * FROM SEMANTIC_VIEW(BANKING_HOL.ANALYTICS.SV_IB_RESEARCH
  DIMENSIONS filings.filing_ticker, filings.form_type METRICS filings.filing_count) ORDER BY 1, 2;

-- 3. Holly: search over filings and calls, the semantic view, and charts
CREATE OR REPLACE AGENT BANKING_HOL.AGENTS.HOLLY
  COMMENT = 'Banking HOL IB4 - research assistant over SEC filings, call transcripts and prices (after the Holly quickstart by Colm Moynihan)'
  PROFILE = '{"display_name": "Holly", "avatar": "robot", "color": "blue"}'
  FROM SPECIFICATION
  $$
  models:
    orchestration: auto
  instructions:
    response: >
      You are Holly, a research assistant for an investment bank's equity desk, covering NVIDIA, Microsoft,
      Amazon and Alphabet. Be clear and data-driven: use tables for numbers, give dates for every price,
      and cite the form type and filing date for anything from an SEC filing, or the event and date for a call.
      Never give a buy or sell recommendation: summarise the evidence for and against, and say it is research,
      not investment advice.
    orchestration: >
      For prices, price trends, S&P 500 membership, sectors, or counting filings, use ResearchAnalyst.
      For what a company said in a 10-K, 10-Q or 8-K (risks, results, guidance, events), use FilingsSearch.
      For what management or analysts said on an earnings call, conference or briefing, use TranscriptsSearch.
      Filter both searches by TICKER when the question names a company (Alphabet is GOOGL).
      For a rounded view of a stock, combine all three, then chart prices with data_to_chart.
    sample_questions:
      - question: "Plot the share price of Microsoft, Amazon, Google and Nvidia over the last 12 months"
      - question: "Are Nvidia, Microsoft, Amazon and Google in the S&P 500?"
      - question: "What did Nvidia's management say about data centre demand on the latest earnings call?"
      - question: "What risks does Nvidia's latest 10-K highlight about export controls?"
      - question: "Compare Nvidia and Microsoft's growth from their latest annual reports in a table"
      - question: "Would you recommend buying Nvidia stock at today's price?"
  tools:
    - tool_spec:
        type: cortex_analyst_text_to_sql
        name: ResearchAnalyst
        description: Daily split-adjusted prices since 2024 (Dow 30 and Alphabet), S&P 500 constituents with sector and industry, and counts of SEC filings by company, form type and date.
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
      semantic_view: BANKING_HOL.ANALYTICS.SV_IB_RESEARCH
      execution_environment:
        type: warehouse
        warehouse: BANKING_WH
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
  $${"messages": [{"role": "user", "content": [{"type": "text", "text": "Are Nvidia, Microsoft, Amazon and Google in the S&P 500?"}]}]}$$)):content AS ANSWER;
