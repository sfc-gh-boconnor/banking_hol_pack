-- =====================================================
-- 23: Investment Banking source data (IB1-IB3), from Snowflake Public Data (Free).
--
-- Based on the quickstart "Quant Research and Data Science with CoCo and AI Functions
-- using Snowflake Public Data" (Snowflake-Labs/sfguide-quantitative-research-ai-functions-
-- and-cortex-code, Apache 2.0). Shared and read-only: what attendees build goes in
-- ANALYTICS, ML and AGENTS (LAB_<USER> in a multi-user account).
--
--   DOW30                 the 30 tickers and company names
--   FSI_DATA              daily prices and momentum features (r_1 .. r_63_21), target y =
--                         the forward 5-day return; the quickstart's feature SQL
--   EARNINGS_CALLS        one row per Dow 30 earnings call since 2024 (earliest version,
--                         point in time), with the analysts' questions pulled out of the
--                         transcript (speakers from other firms, or with an analyst role)
--                         so AI scoring reads the Q&A only, about a quarter of the text
--   LIVE_QUARTER_CALLS    the latest full quarter's calls: what IB1 scores live
--   SENTIMENT_HISTORY     every earlier quarter, scored once with the same prompt and
--                         loaded from data/ib/ (scoring every call in every account at
--                         provisioning would cost millions of tokens per account)
-- Needs SNOWFLAKE_PUBLIC_DATA_FREE (setup/00_admin_provision.sql 0.5b).
-- =====================================================
USE ROLE HOL_ADMIN;
CREATE SCHEMA IF NOT EXISTS BANKING_HOL.MARKETS
  COMMENT = 'Investment Banking (IB1-IB3): Dow 30 prices, momentum features and earnings calls from Snowflake Public Data. Read-only';
USE SCHEMA BANKING_HOL.MARKETS;

CREATE OR REPLACE TABLE DOW30 (TICKER VARCHAR, COMPANY_NAME VARCHAR)
  COMMENT = 'The 30 tickers the IB modules use (the quickstart''s list)';
INSERT INTO DOW30 VALUES
  ('MMM','3M'), ('AXP','American Express'), ('AMGN','Amgen'), ('AMZN','Amazon'), ('AAPL','Apple'),
  ('BA','Boeing'), ('CAT','Caterpillar'), ('CVX','Chevron'), ('CSCO','Cisco'), ('KO','Coca-Cola'),
  ('DIS','Disney'), ('GS','Goldman Sachs'), ('HD','Home Depot'), ('HON','Honeywell'), ('IBM','IBM'),
  ('JNJ','Johnson & Johnson'), ('JPM','JPMorgan Chase'), ('MCD','McDonald''s'), ('MRK','Merck'),
  ('MSFT','Microsoft'), ('NKE','Nike'), ('PG','Procter & Gamble'), ('RTX','RTX'), ('CRM','Salesforce'),
  ('SHW','Sherwin-Williams'), ('TRV','Travelers'), ('UNH','UnitedHealth'), ('V','Visa'),
  ('WMT','Walmart'), ('NVDA','NVIDIA');

CREATE OR REPLACE TABLE FSI_DATA
  COMMENT = 'Dow 30 daily close and momentum features: r_1 (1 day), r_5_1, r_10_5, r_21_10, r_63_21 (log returns between lags); y = log return t+2 to t+6, the target'
AS
WITH prices AS (
    SELECT p.TICKER, p.DATE, p.VALUE AS PRICE
    FROM SNOWFLAKE_PUBLIC_DATA_FREE.PUBLIC_DATA_FREE.STOCK_PRICE_TIMESERIES p
    JOIN DOW30 d ON d.TICKER = p.TICKER
    WHERE p.VARIABLE = 'post-market_close' AND p.DATE >= '2020-01-01' AND p.VALUE > 0
),
f AS (
    SELECT TICKER, DATE, PRICE,
        LN(PRICE / LAG(PRICE, 1) OVER (PARTITION BY TICKER ORDER BY DATE))                      AS R_1,
        LN(LAG(PRICE, 1) OVER (PARTITION BY TICKER ORDER BY DATE) / LAG(PRICE, 5) OVER (PARTITION BY TICKER ORDER BY DATE))       AS R_5_1,
        LN(LAG(PRICE, 5) OVER (PARTITION BY TICKER ORDER BY DATE) / LAG(PRICE, 10) OVER (PARTITION BY TICKER ORDER BY DATE))      AS R_10_5,
        LN(LAG(PRICE, 10) OVER (PARTITION BY TICKER ORDER BY DATE) / LAG(PRICE, 21) OVER (PARTITION BY TICKER ORDER BY DATE))     AS R_21_10,
        LN(LAG(PRICE, 21) OVER (PARTITION BY TICKER ORDER BY DATE) / LAG(PRICE, 63) OVER (PARTITION BY TICKER ORDER BY DATE))     AS R_63_21,
        LN(LEAD(PRICE, 6) OVER (PARTITION BY TICKER ORDER BY DATE) / LEAD(PRICE, 2) OVER (PARTITION BY TICKER ORDER BY DATE))     AS Y
    FROM prices
)
SELECT * FROM f
WHERE R_1 IS NOT NULL AND R_5_1 IS NOT NULL AND R_10_5 IS NOT NULL AND R_21_10 IS NOT NULL AND R_63_21 IS NOT NULL;
-- Y is NULL for the last 6 trading days: those are the rows IB2 predicts

CREATE OR REPLACE TABLE EARNINGS_CALLS
  COMMENT = 'Dow 30 earnings calls since 2024: one row per call (earliest version), with the analysts'' questions extracted and the number of analysts who asked'
AS
WITH calls AS (
    SELECT t.PRIMARY_TICKER AS TICKER, t.COMPANY_NAME, t.FISCAL_PERIOD, t.FISCAL_YEAR, t.EVENT_TIMESTAMP,
           t.CREATED_AT, t.TRANSCRIPT
    FROM SNOWFLAKE_PUBLIC_DATA_FREE.PUBLIC_DATA_FREE.COMPANY_EVENT_TRANSCRIPT_ATTRIBUTES t
    JOIN DOW30 d ON d.TICKER = t.PRIMARY_TICKER
    WHERE t.EVENT_TYPE = 'Earnings Call' AND t.TRANSCRIPT_TYPE = 'SPEAKERS_ANNOTATED'
      AND t.TRANSCRIPT IS NOT NULL AND t.EVENT_TIMESTAMP >= '2024-01-01'
    QUALIFY ROW_NUMBER() OVER (PARTITION BY t.PRIMARY_TICKER, t.EVENT_TIMESTAMP ORDER BY t.CREATED_AT) = 1
),
speakers AS (
    -- an analyst: an analyst or research role, or a speaker from another firm (not the operator)
    SELECT c.TICKER, c.EVENT_TIMESTAMP, m.value:speaker::INT AS SPEAKER,
           m.value:speaker_data:name::VARCHAR AS NAME, m.value:speaker_data:company::VARCHAR AS FIRM
    FROM calls c, LATERAL FLATTEN(c.TRANSCRIPT:speaker_mapping) m
    WHERE m.value:speaker_data:role::VARCHAR ILIKE ANY ('%analyst%', '%research%')
       OR (m.value:speaker_data:company IS NOT NULL
           AND NOT CONTAINS(UPPER(m.value:speaker_data:company::VARCHAR), UPPER(SPLIT_PART(c.COMPANY_NAME, ' ', 1)))
           AND m.value:speaker_data:role::VARCHAR NOT ILIKE '%investor relations%')
),
questions AS (
    SELECT c.TICKER, c.EVENT_TIMESTAMP,
           LISTAGG(s.NAME || COALESCE(' (' || s.FIRM || ')', '') || ': ' || p.value:text::VARCHAR, '\n\n')
             WITHIN GROUP (ORDER BY p.index) AS ANALYST_QUESTIONS
    FROM calls c, LATERAL FLATTEN(c.TRANSCRIPT:paragraphs) p, speakers s
    WHERE s.TICKER = c.TICKER AND s.EVENT_TIMESTAMP = c.EVENT_TIMESTAMP AND s.SPEAKER = p.value:speaker::INT
    GROUP BY 1, 2
),
analysts AS (
    SELECT TICKER, EVENT_TIMESTAMP, COUNT(DISTINCT NAME) AS ANALYST_COUNT FROM speakers GROUP BY 1, 2
)
SELECT c.TICKER, c.COMPANY_NAME, c.FISCAL_PERIOD, c.FISCAL_YEAR, c.EVENT_TIMESTAMP,
       DATE_TRUNC('quarter', c.EVENT_TIMESTAMP)::DATE AS CALL_QUARTER,
       COALESCE(a.ANALYST_COUNT, 0) AS ANALYST_COUNT,
       q.ANALYST_QUESTIONS, c.TRANSCRIPT
FROM calls c
LEFT JOIN questions q ON q.TICKER = c.TICKER AND q.EVENT_TIMESTAMP = c.EVENT_TIMESTAMP
LEFT JOIN analysts a  ON a.TICKER = c.TICKER AND a.EVENT_TIMESTAMP = c.EVENT_TIMESTAMP;

CREATE OR REPLACE VIEW LIVE_QUARTER_CALLS
  COMMENT = 'The latest quarter with most Dow 30 calls reported (20 or more): the calls IB1 scores live'
AS
SELECT * FROM EARNINGS_CALLS
WHERE CALL_QUARTER = (SELECT MAX(CALL_QUARTER) FROM (SELECT CALL_QUARTER FROM EARNINGS_CALLS GROUP BY 1 HAVING COUNT(*) >= 20));

-- The prescored history is loaded by setup/23b_ib_history.sql once the loader has copied data/ib/ here
CREATE STAGE IF NOT EXISTS IB_SEED COMMENT = 'Investment Banking seed files (data/ib)';
GRANT USAGE ON SCHEMA BANKING_HOL.MARKETS TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON ALL TABLES IN SCHEMA BANKING_HOL.MARKETS TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON ALL VIEWS IN SCHEMA BANKING_HOL.MARKETS TO ROLE HOL_PARTICIPANT;

-- IB2's model in one call, for its answer key and the IB3 Fast-forward catch-up. Caller's rights:
-- the model, predictions and backtest belong to the attendee, in the ML schema they pass
-- (BANKING_HOL.ML, or LAB_<USER>.ML in a multi-user account). Attendees build the same thing
-- step by step in notebooks/ib2_momentum_model.ipynb.
--   walk-forward by quarter: for each of the last 4 test quarters, train on quarters before
--   Q-2, early-stop on Q-2 and Q-1, test on Q; XGBoost, a 2 x 2 grid. One model,
--   ML.IB_MOMENTUM_MODEL, a version per test quarter (latest is the default) with its metrics.
--   ML.IB_BACKTEST: per test quarter, rank IC, RMSE and the top-5 minus bottom-5 forward return.
--   ML.IB_PREDICTIONS: the latest date's predicted 5-day return and rank for every ticker.
CREATE OR REPLACE PROCEDURE BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM(ML_SCHEMA VARCHAR)
RETURNS VARCHAR
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python', 'snowflake-ml-python==2.9.0', 'xgboost', 'scikit-learn', 'pandas', 'scipy')
HANDLER = 'run'
EXECUTE AS CALLER
AS
$$
import pandas as pd
from scipy.stats import spearmanr
from xgboost import XGBRegressor
from snowflake.ml.registry import Registry

FEATURES = ["R_1", "R_5_1", "R_10_5", "R_21_10", "R_63_21"]
MODEL = "IB_MOMENTUM_MODEL"


def run(session, ml_schema):
    db, schema = ml_schema.split(".")
    df = session.table("BANKING_HOL.MARKETS.FSI_DATA").to_pandas()
    df["Q"] = pd.PeriodIndex(pd.to_datetime(df["DATE"]), freq="Q")
    known = df[df["Y"].notna()]
    quarters = sorted(known["Q"].unique())
    tests = quarters[-4:]
    reg = Registry(session=session, database_name=db, schema_name=schema)
    session.sql(f"DROP MODEL IF EXISTS {db}.{schema}.{MODEL}").collect()
    backtest, last = [], None
    for q in tests:
        train = known[known["Q"] < q - 2]
        val = known[(known["Q"] >= q - 2) & (known["Q"] < q)]
        test = known[known["Q"] == q]
        best = None
        for lr in (0.05, 0.10):
            for depth in (3, 5):
                m = XGBRegressor(n_estimators=400, learning_rate=lr, max_depth=depth, subsample=0.8,
                                 colsample_bytree=0.8, early_stopping_rounds=50, eval_metric="rmse")
                m.fit(train[FEATURES], train["Y"], eval_set=[(val[FEATURES], val["Y"])], verbose=False)
                score = m.best_score
                if best is None or score < best[0]:
                    best = (score, m, lr, depth)
        _, m, lr, depth = best
        pred = m.predict(test[FEATURES])
        t = test.assign(P=pred)
        ic = t.groupby("DATE").apply(lambda g: spearmanr(g["P"], g["Y"])[0]).mean()
        rmse = float(((t["P"] - t["Y"]) ** 2).mean() ** 0.5)
        ranked = t.assign(R=t.groupby("DATE")["P"].rank(ascending=False))
        n = ranked.groupby("DATE")["R"].transform("max")
        ls = (ranked[ranked["R"] <= 5].groupby("DATE")["Y"].mean() - ranked[ranked["R"] > n - 5].groupby("DATE")["Y"].mean()).mean()
        version = f"Q{q.year}_{q.quarter}"
        mv = reg.log_model(m, model_name=MODEL, version_name=version, sample_input_data=train[FEATURES].head(100),
                           target_platforms=["WAREHOUSE"],
                           comment=f"Walk-forward momentum model tested on {q} (learning rate {lr}, depth {depth})")
        for k, v in {"rank_ic": float(ic), "rmse": rmse, "long_short_5d": float(ls), "learning_rate": lr, "max_depth": depth}.items():
            mv.set_metric(k, v)
        backtest.append({"TEST_QUARTER": str(q), "MODEL_VERSION": version, "RANK_IC": float(ic), "RMSE": rmse,
                         "LONG_SHORT_5D": float(ls), "TEST_ROWS": len(t)})
        last = (version, m)
    session.sql(f"ALTER MODEL {db}.{schema}.{MODEL} SET DEFAULT_VERSION = {last[0]}").collect()
    session.write_pandas(pd.DataFrame(backtest), "IB_BACKTEST", database=db, schema=schema,
                         auto_create_table=True, overwrite=True)
    latest = df[df["DATE"] == df["DATE"].max()].copy()
    latest["PREDICTED_RETURN_5D"] = last[1].predict(latest[FEATURES])
    # a unique rank: shallow trees give several stocks the same prediction, so ties go by ticker
    latest = latest.sort_values(["PREDICTED_RETURN_5D", "TICKER"], ascending=[False, True])
    latest["PREDICTED_RANK"] = range(1, len(latest) + 1)
    out = latest[["TICKER", "DATE", "PREDICTED_RETURN_5D", "PREDICTED_RANK"]].rename(columns={"DATE": "AS_OF_DATE"})
    out["MODEL_VERSION"] = last[0]
    session.write_pandas(out, "IB_PREDICTIONS", database=db, schema=schema, auto_create_table=True, overwrite=True)
    return f"{MODEL}: versions {', '.join(b['MODEL_VERSION'] for b in backtest)}; default {last[0]}; {len(out)} predictions for {out['AS_OF_DATE'].max()}"
$$;
GRANT USAGE ON PROCEDURE BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM(VARCHAR) TO ROLE HOL_PARTICIPANT;
-- the executive demo trains its own copy into BANKING_DEMO.ML (setup/12h_demo_markets.sql)
GRANT USAGE ON PROCEDURE BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM(VARCHAR) TO ROLE HOL_ADMIN;
