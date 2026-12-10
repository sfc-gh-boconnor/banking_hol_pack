-- =====================================================
-- IB2: Momentum model with walk-forward validation (answer key)
-- Attendees build this step by step in notebooks/ib2_momentum_model.ipynb with Cortex Code.
-- The same pipeline, in one call: BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM (setup/23_ib_seed.sql)
-- trains walk-forward by quarter (train on quarters before Q-2, early-stop on Q-2 and Q-1,
-- test on Q; XGBoost, a 2 x 2 grid), registers ML.IB_MOMENTUM_MODEL with a version per test
-- quarter, and writes ML.IB_BACKTEST and ML.IB_PREDICTIONS. Standalone form: BANKING_HOL.ML
-- (LAB_<USER>.ML in a multi-user account).
-- Based on the quickstart "Quant Research and Data Science with CoCo and AI Functions using
-- Snowflake Public Data" (Apache 2.0): LightGBM there, XGBoost here (in the notebook runtime and
-- the warehouse), one model with versions instead of a model per quarter, a smaller grid.
-- =====================================================
USE ROLE HOL_PARTICIPANT;
USE WAREHOUSE BANKING_WH;

-- 1. The features
SELECT TICKER, DATE, PRICE, R_1, R_5_1, R_10_5, R_21_10, R_63_21, Y
FROM BANKING_HOL.MARKETS.FSI_DATA WHERE TICKER = 'JPM' ORDER BY DATE DESC LIMIT 10;

-- 2-4. Train, register and predict (about 2 minutes)
CALL BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM('BANKING_HOL.ML');

SHOW VERSIONS IN MODEL BANKING_HOL.ML.IB_MOMENTUM_MODEL;

SELECT * FROM BANKING_HOL.ML.IB_PREDICTIONS ORDER BY PREDICTED_RANK;

-- Predict with the registered model from SQL: the default version's PREDICT method
WITH m AS MODEL BANKING_HOL.ML.IB_MOMENTUM_MODEL
SELECT f.TICKER, m!PREDICT(f.R_1, f.R_5_1, f.R_10_5, f.R_21_10, f.R_63_21):output_feature_0::FLOAT AS PREDICTED_RETURN_5D
FROM BANKING_HOL.MARKETS.FSI_DATA f
WHERE f.DATE = (SELECT MAX(DATE) FROM BANKING_HOL.MARKETS.FSI_DATA)
ORDER BY PREDICTED_RETURN_5D DESC LIMIT 5;

-- 5. The backtest: rank IC and the top-5 minus bottom-5 forward return per test quarter
SELECT * FROM BANKING_HOL.ML.IB_BACKTEST ORDER BY TEST_QUARTER;
