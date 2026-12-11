# IB2: Momentum model with walk-forward validation

| | |
|---|---|
| **Persona** | Quant data scientist (Investment Banking) |
| **Time** | ~45 min |
| **Prerequisites** | C1 only (IB1 recommended). Uses `BANKING_HOL.MARKETS.FSI_DATA`, Dow 30 prices and momentum features built at provisioning from Snowflake Public Data |
| **Based on** | [Quant Research and Data Science with CoCo and AI Functions using Snowflake Public Data](https://www.snowflake.com/en/developers/guides/quantitative-research-with-ai-functions-and-coco/) by Harry Yu, Serena Zou, Constantin Stanca and Dureti Shemsi |
| **Reference** | [`ib2.sql`](ib2.sql) |

## Business question
> Does a stock's recent momentum predict its next week? Can we test that honestly, quarter by quarter, with no peeking at the future, and put the model somewhere the desk and an agent can use it?

## What you'll build
- Walk-forward training by quarter, each quarter tracked as a run in the experiment `ML.IB_MOMENTUM`
- Model `ML.IB_MOMENTUM_MODEL` in the Model Registry, with a version per test quarter and the latest as the default
- Table `ML.IB_PREDICTIONS`: every Dow 30 stock's predicted 5-day return and rank for the latest date
- Table `ML.IB_BACKTEST`: rank IC and the top-5 minus bottom-5 return for each test quarter

## Steps
### Go back Home and open the banking-hol-pack Workspace
Where: the **Home / CoCo** toggle > **Home**, then **Projects > Workspaces** > the **My Workspace** dropdown (top left) > **banking-hol-pack**
Media: start_open_workspace.mp4 | CoCo > Home > Workspaces > banking-hol-pack, then the Cortex Code sidebar
1. Switch the toggle at the top left back to **Home**.
2. Open **Projects > Workspaces**.
3. Open the **My Workspace** dropdown (top left) and pick **banking-hol-pack**.
**Tip:** Snowsight sometimes reopens **My Workspace**. Check the name at the top left whenever you come back.
Expect: the banking-hol-pack Workspace open, with `notebooks/` and `vignettes/` in the file explorer

### Open the starter notebook and connect it
Where: the **banking-hol-pack** Workspace > file explorer > `notebooks/ib2_momentum_model.ipynb`
Media: ib2_notebook_service.mp4 | Open ib2_momentum_model > Create new service > NOTEBOOK_POOL, 1 hour, HOL_NOTEBOOK_ACCESS_INTEGRATION
1. Open `notebooks/` > **ib2_momentum_model.ipynb** in the file explorer.
2. In the notebook toolbar, click the arrow next to the status dot (right of the blue run button).
3. Choose **Create new service**, or pick the one you made in another module under **Select service** (usually `USER_SERVICE_1`).
4. For a new service, expand **Service settings** and set **Compute pool** to **NOTEBOOK_POOL** and **Idle timeout** to **1 hour**. Leave the rest.
5. Click **Create and connect**. The first start takes 1-2 minutes.
6. Check the role is **HOL_PARTICIPANT** and the warehouse is **BANKING_WH** (role and warehouse button in the notebook toolbar).
The notebook runtime already has `snowflake-ml-python`, XGBoost, scikit-learn and SciPy.
Expect: the starter notebook open with its numbered headings, and the status dot showing the service connected

### Explore the momentum features
Where: the Cortex Code sidebar, with `ib2_momentum_model` open
Media: ib2_coco_sidebar.mp4 | Open the Cortex Code sidebar from ib2_momentum_model, then paste the prompt
1. With `ib2_momentum_model` open, click the round **Cortex Code** button at the bottom right of the Workspace.
2. Press **New chat** if it opens an earlier chat, paste the prompt and press **Enter**.
3. **Allow** each command, then run the cells it adds.
```prompt
In the open notebook ib2_momentum_model, put each cell I ask for under its matching numbered heading. Under heading 1, add a SQL cell named features that shows, for BANKING_HOL.MARKETS.FSI_DATA, the row count, date range and number of tickers, and the last 5 rows for JPM. Then add a Python cell named feature_story that explains each feature in one line (R_1 is the 1-day log return, R_5_1 from 5 days ago to yesterday, R_10_5, R_21_10, R_63_21 the older windows, and Y the log return from 2 to 6 trading days ahead, the target) and plots the average of each feature by month across all tickers. Run both.
```
Expect: about 48,000 rows, 30 tickers, daily from early 2020, and a chart where every feature swings around zero
**Tip:** Y starts two days ahead, not tomorrow. That leaves a day to trade on the signal, and stops the model learning from a price it couldn't have acted on.
Check: ib2_features_seen

### Train walk-forward by quarter
```prompt
Under heading 2, add a Python cell named walk_forward that reads BANKING_HOL.MARKETS.FSI_DATA with the active Snowpark session into pandas (rows with Y not null), adds a calendar quarter column, and for each of the last 4 quarters Q: trains on quarters before Q-2, validates on Q-2 and Q-1, and tests on Q. Use XGBRegressor on R_1, R_5_1, R_10_5, R_21_10 and R_63_21 with 400 trees, subsample 0.8, early stopping after 50 rounds on the validation RMSE, and a grid of learning rate 0.05 and 0.10 and max depth 3 and 5, keeping the best on validation. For each test quarter compute the RMSE, the rank IC (the average daily Spearman correlation between predicted and actual Y) and the long-short return (the average of Y for the top 5 predicted stocks minus the bottom 5, each day). Track each test quarter as a run in the Snowflake experiment IB_MOMENTUM in BANKING_HOL.ML with snowflake.ml.experiment.ExperimentTracking, logging the parameters and those three metrics, with a timestamped run name. Keep each quarter's best model in a dict. Run it.
```
**Important:** a quarter's model only ever sees data from before it. That's what makes the test honest: a random split would let the model learn from next week to predict last week.
Expect: four runs, each a minute or less. RMSE about 0.03 to 0.04, rank IC close to zero (between about -0.05 and 0.08), and a long-short return of a fraction of a percent either way
**Tip:** a rank IC that small is normal for price momentum alone: markets are hard to predict. IB3 puts it next to the analysts' sentiment from IB1, which a quant would test as a second signal.

### Register the model
Media: ib2_model_registry.mp4 | Machine learning > Models > IB_MOMENTUM_MODEL
```prompt
Under heading 3, add a Python cell named register that logs each quarter's model from walk_forward to the Snowflake Model Registry in BANKING_HOL.ML as one model IB_MOMENTUM_MODEL, with a version per test quarter named like Q2026_3, sample input of 100 training rows of the five features, target platform WAREHOUSE, and the rank IC, RMSE and long-short return as metrics. Drop IB_MOMENTUM_MODEL first if it exists. Make the latest quarter's version the default, then show the versions and their metrics. Run it.
```
Then look at it: **Machine learning > Models** > **IB_MOMENTUM_MODEL** shows four versions and their metrics.
Expect: IB_MOMENTUM_MODEL with four versions (Q2025_4 to Q2026_3 or the four latest), metrics on each, the latest as the default
Check: ib2_model_registered

### Predict the next 5 days
```prompt
Under heading 4, add a Python cell named predict that runs the default version of IB_MOMENTUM_MODEL from the registry on every ticker's row for the latest DATE in BANKING_HOL.MARKETS.FSI_DATA (these rows have no Y yet), and writes TICKER, AS_OF_DATE, PREDICTED_RETURN_5D, PREDICTED_RANK (1 to 30, 1 is the highest predicted return, ties broken by ticker so every rank is unique) and MODEL_VERSION to the table BANKING_HOL.ML.IB_PREDICTIONS, replacing it. Then add a SQL cell named top_bottom that calls the model from SQL with WITH m AS MODEL BANKING_HOL.ML.IB_MOMENTUM_MODEL and m!PREDICT on the five features for the latest date, and shows the top 5 and bottom 5 next to IB_PREDICTIONS to show they agree. Run both.
```
Expect: 30 predictions for the latest date, mostly within ±0.4%, and the SQL call giving the same numbers as the table
**Tip:** several stocks can share a prediction: shallow trees put similar momentum in the same leaf. Treat the rank as a coarse signal, not a precise forecast.
Check: ib2_predictions

### Backtest a long-short portfolio
```prompt
Under heading 5, add a Python cell named backtest that writes the four test quarters' TEST_QUARTER, MODEL_VERSION, RANK_IC, RMSE, LONG_SHORT_5D and TEST_ROWS to BANKING_HOL.ML.IB_BACKTEST, replacing it, then charts the cumulative daily long-short return across the four quarters and explains in three sentences for a portfolio manager whether this signal is worth trading on its own. Run it.
```
Expect: the backtest table and a cumulative return line that wanders around zero, with an explanation that momentum alone is weak and would need costs, other signals and more history before trading
**Tip:** stuck or short of time? `CALL BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM('BANKING_HOL.ML')` builds the same model, predictions and backtest in about 2 minutes (in a multi-user account use your own lab database, for example `LAB_YOURNAME.ML`). IB3's Fast-forward runs it for you.

## Check your work
The model is in the registry with its versions, and the predictions table holds every Dow 30 stock for the latest date.

## In your bank
Under model risk rules a trading signal needs the evidence this module leaves behind: every quarter's run in the experiment, the exact version that made each prediction in the registry, and an out-of-sample backtest. Based on the Snowflake quickstart [Quant Research and Data Science with CoCo and AI Functions using Snowflake Public Data](https://www.snowflake.com/en/developers/guides/quantitative-research-with-ai-functions-and-coco/) by Harry Yu, Serena Zou, Constantin Stanca and Dureti Shemsi (LightGBM there, XGBoost here).
