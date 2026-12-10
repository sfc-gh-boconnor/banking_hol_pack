-- =====================================================
-- IB3: Quant research agent and AI dashboard (answer key)
-- Needs IB1 (ANALYTICS.IB_ANALYST_SENTIMENT, IB_SENTIMENT_SEARCH, SV_IB_SENTIMENT) and IB2
-- (ML.IB_PREDICTIONS); the Fast-forward catch-up setup/catchup/ib_foundation.sql builds both.
-- Standalone form: BANKING_HOL. In a multi-user account the Lab Companion rewrites ANALYTICS,
-- ML and AGENTS to your own LAB_<USER> database.
-- Based on the quickstart "Quant Research and Data Science with CoCo and AI Functions using
-- Snowflake Public Data" (Apache 2.0), modernised: a function tool instead of a sandboxed
-- procedure, no email tool (the dashboard is what the team opens), orchestration model auto.
-- The dashboard itself (Workspace > + > Dashboard) is built with Cortex Code; see the README.
-- =====================================================
USE ROLE HOL_PARTICIPANT;
USE WAREHOUSE BANKING_WH;
USE SCHEMA BANKING_HOL.AGENTS;

-- 1. The prediction tool: the top and bottom N stocks by predicted 5-day return, each with its
--    latest analyst sentiment, as JSON for the agent
CREATE OR REPLACE FUNCTION BANKING_HOL.AGENTS.IB_TOP_BOTTOM_PREDICTIONS(TOP_N INTEGER)
RETURNS VARIANT
COMMENT = 'Agent tool: top and bottom N Dow 30 stocks by predicted 5-day return (IB2), with their latest analyst sentiment (IB1)'
AS
$$
    WITH p AS (
        SELECT p.TICKER, p.AS_OF_DATE, p.PREDICTED_RETURN_5D, p.PREDICTED_RANK, p.MODEL_VERSION,
               COUNT(*) OVER () AS N
        FROM BANKING_HOL.ML.IB_PREDICTIONS p
    ),
    s AS (
        SELECT TICKER, SENTIMENT_SCORE, SENTIMENT_REASON, EVENT_TIMESTAMP::DATE AS CALL_DATE
        FROM BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT
        QUALIFY ROW_NUMBER() OVER (PARTITION BY TICKER ORDER BY EVENT_TIMESTAMP DESC) = 1
    ),
    ranked AS (
        SELECT p.*, s.SENTIMENT_SCORE, s.SENTIMENT_REASON, s.CALL_DATE
        FROM p LEFT JOIN s ON s.TICKER = p.TICKER
        WHERE p.PREDICTED_RANK <= LEAST(GREATEST(COALESCE(TOP_N, 5), 1), 15)
           OR p.PREDICTED_RANK > p.N - LEAST(GREATEST(COALESCE(TOP_N, 5), 1), 15)
    )
    SELECT OBJECT_CONSTRUCT(
        'as_of_date', MAX(AS_OF_DATE), 'model_version', MAX(MODEL_VERSION),
        'note', 'predicted log return over trading days 2 to 6 ahead; rank 1 is the highest',
        'top', ARRAY_AGG(IFF(PREDICTED_RANK <= LEAST(GREATEST(COALESCE(TOP_N, 5), 1), 15), OBJECT_CONSTRUCT(
                   'ticker', TICKER, 'rank', PREDICTED_RANK, 'predicted_return_5d', ROUND(PREDICTED_RETURN_5D, 5),
                   'analyst_sentiment', SENTIMENT_SCORE, 'last_call', CALL_DATE, 'why', SENTIMENT_REASON), NULL))
                 WITHIN GROUP (ORDER BY PREDICTED_RANK),
        'bottom', ARRAY_AGG(IFF(PREDICTED_RANK > N - LEAST(GREATEST(COALESCE(TOP_N, 5), 1), 15), OBJECT_CONSTRUCT(
                   'ticker', TICKER, 'rank', PREDICTED_RANK, 'predicted_return_5d', ROUND(PREDICTED_RETURN_5D, 5),
                   'analyst_sentiment', SENTIMENT_SCORE, 'last_call', CALL_DATE, 'why', SENTIMENT_REASON), NULL))
                 WITHIN GROUP (ORDER BY PREDICTED_RANK DESC))::VARIANT
    FROM ranked
$$;

SELECT BANKING_HOL.AGENTS.IB_TOP_BOTTOM_PREDICTIONS(3) AS RESULT;

-- 2. The agent: predictions, structured sentiment and searchable reasons
CREATE OR REPLACE AGENT BANKING_HOL.AGENTS.QUANT_RESEARCH_AGENT
  COMMENT = 'Banking HOL IB3 - Dow 30 predictions, analyst sentiment and earnings call themes'
  PROFILE = '{"display_name": "Quant Research Agent", "color": "blue"}'
  FROM SPECIFICATION
  $$
  models:
    orchestration: auto
  instructions:
    response: >
      You are a quantitative research assistant for Dow 30 stocks. Be concise and data-driven:
      give numbers, dates and the model version, and say plainly that the momentum signal is weak
      on its own (rank IC near zero) whenever you recommend stocks.
    orchestration: >
      For stock picks, rankings or predictions, call StockPredictions first.
      For sentiment scores, counts, averages, trends or comparisons across companies or quarters, use Sentiment.
      For what analysts said, worried about or praised, search SentimentSearch and quote the reasons.
      When asked to compare predictions with sentiment, call StockPredictions and then Sentiment or SentimentSearch.
    sample_questions:
      - question: "What are the top 3 and bottom 3 stocks by predicted 5-day return?"
      - question: "Which companies had the most positive analyst sentiment this quarter?"
      - question: "Which companies did analysts worry about margins for?"
      - question: "Do the top predicted stocks also have bullish analyst sentiment?"
  tools:
    - tool_spec:
        type: generic
        name: StockPredictions
        description: Top and bottom N Dow 30 stocks by the IB2 momentum model's predicted 5-day return for the latest date, each with its latest analyst sentiment score and reason.
        input_schema:
          type: object
          properties:
            top_n:
              type: integer
              description: How many stocks at each end, 1 to 15 (default 5)
          required: [top_n]
    - tool_spec:
        type: cortex_analyst_text_to_sql
        name: Sentiment
        description: Analyst sentiment (1-10) on every Dow 30 earnings call since 2024 - scores, analyst counts and reasons by company, call date and quarter.
    - tool_spec:
        type: cortex_search
        name: SentimentSearch
        description: Semantic search over why analysts sounded positive or negative on each Dow 30 earnings call.
  tool_resources:
    StockPredictions:
      type: function
      identifier: BANKING_HOL.AGENTS.IB_TOP_BOTTOM_PREDICTIONS
      execution_environment:
        type: warehouse
        warehouse: BANKING_WH
    Sentiment:
      semantic_view: BANKING_HOL.ANALYTICS.SV_IB_SENTIMENT
      execution_environment:
        type: warehouse
        warehouse: BANKING_WH
    SentimentSearch:
      name: BANKING_HOL.ANALYTICS.IB_SENTIMENT_SEARCH
      max_results: 5
      title_column: TICKER
  $$;

-- 3. Test it (or in Snowsight: AI & ML > Agents > QUANT_RESEARCH_AGENT > Playground)
SELECT SNOWFLAKE.CORTEX.DATA_AGENT_RUN(
  'BANKING_HOL.AGENTS.QUANT_RESEARCH_AGENT',
  $${"messages":[{"role":"user","content":[{"type":"text","text":"Give me the top 3 and bottom 3 stocks by predicted 5-day return, and say whether analyst sentiment agrees."}]}]}$$
) AS RESPONSE;

-- 4. The dashboard's tiles (built in the Workspace with Cortex Code, then published to CoWork):
-- sentiment by company this quarter
SELECT COMPANY_NAME, SENTIMENT_SCORE, ANALYST_COUNT FROM BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT
WHERE CALL_QUARTER = (SELECT MAX(CALL_QUARTER) FROM BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT) ORDER BY SENTIMENT_SCORE DESC;
-- prediction against sentiment, one point per stock
SELECT p.TICKER, p.PREDICTED_RETURN_5D, s.SENTIMENT_SCORE
FROM BANKING_HOL.ML.IB_PREDICTIONS p
JOIN BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT s ON s.TICKER = p.TICKER
QUALIFY ROW_NUMBER() OVER (PARTITION BY s.TICKER ORDER BY s.EVENT_TIMESTAMP DESC) = 1;
-- average sentiment by quarter
SELECT CALL_QUARTER, AVG(SENTIMENT_SCORE) AS AVG_SENTIMENT, COUNT(*) AS CALLS
FROM BANKING_HOL.ANALYTICS.IB_ANALYST_SENTIMENT GROUP BY 1 ORDER BY 1;
