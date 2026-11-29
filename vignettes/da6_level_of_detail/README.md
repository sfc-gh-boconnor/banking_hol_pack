# DA6: Level of detail analysis in a semantic view

| | |
|---|---|
| **Persona** | Data Analyst (Retail Banking), Tableau, Power BI and BI users |
| **Time** | ~40 min |
| **Prerequisites** | DA5 (uses `ANALYTICS.CUSTOMER_VALUE` and `CUSTOMER_VALUE_SEGMENTS`; to catch up, run `vignettes/da5_customer_value/da5.sql`) |

## Business question
> How does each neighbourhood, branch and segment compare with its city and with the UK, on profit per customer and on lifetime value at risk, from one set of definitions everyone shares?

## What you'll build
- View `ANALYTICS.CUSTOMER_VALUE_DETAIL`: one row per retail customer with 12-month profit, lifetime value, value at risk and value segment
- Semantic view `ANALYTICS.SV_CUSTOMER_VALUE` with **level of detail (LOD) metrics**: FIXED, INCLUDE and EXCLUDE, the same ideas as Tableau's LOD expressions
- Stored procedure `ANALYTICS.CUSTOMER_VALUE_COMPARE`: the LOD comparisons as an agent tool
- Agent `SNOWFLAKE_INTELLIGENCE.AGENTS.CUSTOMER_VALUE_ADVISOR`, listed in Snowflake CoWork, that answers the same comparisons in plain English
- Dashboard `customer_value`, built on the LOD metrics and published to CoWork

## Level of detail, in one paragraph
A normal metric is worked out at whatever grain the query groups by. An LOD metric is worked out at a different grain:

| | What it does | Here |
|---|---|---|
| **INCLUDE DIMENSIONS** | adds a finer grain for one calculation, then rolls it up | total each customer's profit first, then average across customers |
| **FIXED DIMENSIONS** | calculates at a set grain, whatever the query groups by | the city's profit per customer, next to every branch or neighbourhood in it |
| **EXCLUDE DIMENSIONS** | removes a grain for one calculation | the UK total, whatever the query groups by, for shares and comparisons |

**Power BI and DAX:** the same comparisons are DAX measures, for example `CALCULATE` with `ALL` or `ALLEXCEPT` for a fixed or excluded grain. Semantic View Autopilot can import a Power BI `.pbix` or `.pbit` file and turn its DAX measures into a semantic view, so the logic moves with you.

**Three ways to write the same view:** SQL (the next step), the Semantic Studio UI, or YAML. They all produce one governed semantic view, and you can switch between them.

**Preview feature:** LOD metrics in semantic views were released as a preview feature on 2 November 2026 (see the [release note](https://docs.snowflake.com/en/release-notes/2026/other/2026-11-02-semantic-views-lod-metrics-preview)). They work in SQL queries and in Semantic Studio. Cortex Analyst and Cortex Agents don't use them yet, so the last step gives the agent a stored procedure that runs the LOD queries for it.

## Steps
### See how a normal metric works
Where: this page
Before any SQL, see the problem level of detail solves. Each SQL step below starts with a small interactive example like this one, using seven made-up customers.

1. Change **Group by** from **Nothing** to **City**, then **Branch**.
2. Watch profit per customer change with each grouping.
3. Press **Show SQL** to see the same idea as a semantic view query.

Explainer: lod-grain

Expect: £43 per customer across the bank, £30 for Leeds and £60 for London.

### Open a SQL file
Where: Snowsight > Projects > Workspaces > + Add new > SQL File, role HOL_PARTICIPANT, warehouse BANKING_WH
1. Name it `da6_level_of_detail.sql` and set the context:
```sql
USE ROLE HOL_PARTICIPANT;
USE WAREHOUSE BANKING_WH;
USE SCHEMA BANKING_HOL.ANALYTICS;
```

### One row per customer
Where: the same SQL file
1. Paste and run:
```sql
CREATE OR REPLACE VIEW CUSTOMER_VALUE_DETAIL
  COMMENT = 'DA6: one row per retail customer with 12-month profit, lifetime value (DA5) and value segment' AS
WITH base AS (
    SELECT c.CUSTOMER_ID, c.CITY, INITCAP(REPLACE(c.SEGMENT, '_', ' ')) AS SEGMENT, b.BRANCH_NAME,
           H3_LATLNG_TO_CELL_STRING(c.HOME_LAT, c.HOME_LON, 7) AS NEIGHBOURHOOD,
           p.PROFIT_12M_GBP, v.LIFETIME_VALUE_GBP, v.VALUE_AT_RISK_GBP,
           s.SEGMENT AS VALUE_SEGMENT, s.NEXT_BEST_OFFER
    FROM BANKING_HOL.RAW_DATA.RB_CUSTOMERS c
    JOIN BANKING_HOL.RETAIL.BRANCHES b ON b.BRANCH_ID = c.HOME_BRANCH_ID
    JOIN (SELECT CUSTOMER_ID, SUM(PROFIT_GBP) AS PROFIT_12M_GBP
          FROM BANKING_HOL.RAW_DATA.RB_MONTHLY_SNAPSHOT GROUP BY 1) p USING (CUSTOMER_ID)
    LEFT JOIN CUSTOMER_VALUE v USING (CUSTOMER_ID)
    LEFT JOIN CUSTOMER_VALUE_SEGMENTS s USING (CUSTOMER_ID))
SELECT * FROM base;
SELECT COUNT(*) AS CUSTOMERS, COUNT(LIFETIME_VALUE_GBP) AS WITH_LIFETIME_VALUE FROM CUSTOMER_VALUE_DETAIL;
```
Expect: 20,000 customers, about 18,400 with a lifetime value (DS4 scored the customers still with the bank on 31 Aug 2026)

### Create the semantic view
Where: the same SQL file
Read the METRICS block before you run it: ordinary metrics first, then INCLUDE, FIXED and EXCLUDE.
1. Paste and run:
```sql
CREATE OR REPLACE SEMANTIC VIEW SV_CUSTOMER_VALUE
  TABLES (
    cust AS CUSTOMER_VALUE_DETAIL PRIMARY KEY (CUSTOMER_ID)
      COMMENT = 'One row per retail customer: 12-month profit, lifetime value, value at risk',
    months AS BANKING_HOL.RAW_DATA.RB_MONTHLY_SNAPSHOT PRIMARY KEY (CUSTOMER_ID, MONTH)
      COMMENT = 'One row per customer per month')
  RELATIONSHIPS (months (CUSTOMER_ID) REFERENCES cust)
  FACTS (
    cust.profit AS PROFIT_12M_GBP, cust.ltv AS LIFETIME_VALUE_GBP, cust.var AS VALUE_AT_RISK_GBP, cust.one AS 1,
    months.month_profit AS PROFIT_GBP)
  DIMENSIONS (
    cust.customer_id AS CUSTOMER_ID, cust.city AS CITY, cust.segment AS SEGMENT,
    cust.branch AS BRANCH_NAME WITH SYNONYMS = ('home branch'),
    cust.neighbourhood AS NEIGHBOURHOOD WITH SYNONYMS = ('hexagon', 'area', 'H3 cell'),
    cust.value_segment AS VALUE_SEGMENT, cust.next_best_offer AS NEXT_BEST_OFFER,
    months.month AS MONTH)
  METRICS (
    -- ordinary metrics: grouped by whatever the query groups by
    cust.customers AS COUNT(cust.customer_id),
    cust.total_profit AS SUM(cust.profit),
    cust.profit_per_customer AS SUM(cust.profit) / COUNT(cust.customer_id),
    cust.lifetime_value AS SUM(cust.ltv),
    cust.value_at_risk AS SUM(cust.var),
    months.avg_profit_per_customer_month AS AVG(months.month_profit)
      COMMENT = 'Average of customer-months: NOT the same as average profit per customer',
    -- INCLUDE: work out each customer's total first, then average across customers
    avg_profit_per_customer AS AVG(SUM(months.month_profit) INCLUDE DIMENSIONS (cust.customer_id))
      COMMENT = 'Average 12-month profit per customer, whatever the query groups by',
    -- FIXED: the city's figures, next to every neighbourhood, branch or segment in it
    city_profit AS SUM(SUM(cust.profit) FIXED DIMENSIONS (cust.city)),
    city_customers AS SUM(SUM(cust.one) FIXED DIMENSIONS (cust.city)),
    city_profit_per_customer AS city_profit / city_customers,
    vs_city_pct AS 100 * (cust.profit_per_customer / city_profit_per_customer - 1)
      COMMENT = 'Profit per customer against the city average, in percent',
    -- EXCLUDE: drop every customer dimension, so this is the UK whatever the query groups by
    uk_profit AS SUM(SUM(cust.profit) EXCLUDE DIMENSIONS (cust.city, cust.segment, cust.branch, cust.neighbourhood, cust.value_segment, cust.next_best_offer)),
    uk_customers AS SUM(SUM(cust.one) EXCLUDE DIMENSIONS (cust.city, cust.segment, cust.branch, cust.neighbourhood, cust.value_segment, cust.next_best_offer)),
    uk_value_at_risk AS SUM(SUM(cust.var) EXCLUDE DIMENSIONS (cust.city, cust.segment, cust.branch, cust.neighbourhood, cust.value_segment, cust.next_best_offer)),
    uk_profit_per_customer AS uk_profit / uk_customers,
    vs_uk_pct AS 100 * (cust.profit_per_customer / uk_profit_per_customer - 1),
    share_of_uk_profit_pct AS 100 * cust.total_profit / uk_profit,
    share_of_uk_value_at_risk_pct AS 100 * cust.value_at_risk / uk_value_at_risk)
  COMMENT = 'DA6: retail customer profit and value, with level of detail (LOD) metrics for city and UK comparisons';
SHOW SEMANTIC METRICS IN SV_CUSTOMER_VALUE;
```
Expect: the semantic view created, with about 20 metrics

### See the same view in Semantic Studio
Where: Snowsight > **AI & ML** > **Cortex Analyst** > **SV_CUSTOMER_VALUE**

Semantic Studio shows the same view as a file you can read and edit.

1. Select **SV_CUSTOMER_VALUE** to open it. It opens as a YAML file in Workspaces.
2. Find the `avg_profit_per_customer`, `city_profit_per_customer` and `uk_profit` metrics.
3. Select the **YAML** tab (or read the file) to see the LOD clause in the governed definition.
4. Select **Monitoring** to see which agent requests use these metrics.

**Important:** don't select **Deploy** yet. Deploy overwrites the live view with your local file. Read first, then close the file.

### Build a view in the UI instead
Where: Snowsight > **Workspaces** > **Add new** > **Semantic View**

Use this when you want a view without writing SQL. The Autopilot wizard asks for a description, example questions and tables.

1. Select **Add new** > **Semantic View**.
2. Name the view `SV_CUSTOMER_VALUE_UI`, choose the schema `BANKING_HOL.ANALYTICS`, and add a description.
3. Under context, pick **SQL Queries**, or upload a **YAML** specification, or a **Power BI** file if you have one.
4. Select the tables `ANALYTICS.CUSTOMER_VALUE_DETAIL` and `RAW_DATA.RB_MONTHLY_SNAPSHOT`, then select **Create and save**.
5. Open the view in Semantic Studio and add the city comparison by hand, or ask CoCo: *Add a metric that compares profit per customer with the city average, in percent.*

Expect: a generated view. Compare its metrics with the SQL version above. The SQL version has the LOD metrics, so use it when you need the FIXED and EXCLUDE comparisons.

### INCLUDE: per customer, not per customer-month
Where: the same SQL file
Press **Step 1** and **Step 2** in the example to see why the two averages differ, then run the same idea on the real data.
Explainer: lod-include
The classic BI mistake: averaging the monthly rows gives profit per customer-*month*. INCLUDE totals each customer first.
1. Paste and run:
```sql
SELECT * FROM SEMANTIC_VIEW(SV_CUSTOMER_VALUE
    DIMENSIONS cust.segment
    METRICS cust.customers, months.avg_profit_per_customer_month, avg_profit_per_customer)
ORDER BY avg_profit_per_customer DESC;
```
Expect: two very different numbers per segment. Premier customers make about £155 per customer-month but about £1,750 per customer a year. Only the second answers "what is a Premier customer worth?"

### FIXED: each branch against its city
Where: the same SQL file
In the example, the city figure repeats on every branch row. Then run the same idea on the real data.
Explainer: lod-fixed
1. Paste and run:
```sql
SELECT * FROM SEMANTIC_VIEW(SV_CUSTOMER_VALUE
    DIMENSIONS cust.city, cust.branch
    METRICS cust.customers, cust.profit_per_customer, city_profit_per_customer, vs_city_pct)
WHERE city = 'Leeds'
ORDER BY vs_city_pct DESC;
```
Expect: every Leeds branch next to the same Leeds figure (about £213 a customer), and how far above or below it each branch is. Leeds Horsforth is about double the city average; Leeds City Centre is well under half of it.
### Filter before or after the comparison
Where: the same SQL file
Where you put a filter changes the benchmark. Try both settings in the example, then run the same idea on the real data.
Explainer: lod-filter
1. Move the Leeds filter **inside** the semantic view clause, paste and run:
```sql
SELECT * FROM SEMANTIC_VIEW(SV_CUSTOMER_VALUE
    DIMENSIONS cust.branch
    METRICS cust.profit_per_customer, uk_profit_per_customer
    WHERE cust.city = 'Leeds');
```
Expect: "UK profit per customer" is now the Leeds figure. A WHERE inside `SEMANTIC_VIEW()` filters the data *before* the LOD calculation (like a context filter in Tableau); a WHERE outside filters the rows *after* it.

### EXCLUDE: shares of the UK
Where: the same SQL file
In the example, switch **Group by** between **City** and **Branch**: the UK total stays the same. Then run the same idea on the real data.
Explainer: lod-exclude
1. Paste and run:
```sql
SELECT * FROM SEMANTIC_VIEW(SV_CUSTOMER_VALUE
    DIMENSIONS cust.city
    METRICS cust.customers, cust.total_profit, share_of_uk_profit_pct, cust.value_at_risk, share_of_uk_value_at_risk_pct)
ORDER BY share_of_uk_value_at_risk_pct DESC;
```
Expect: London holds about a quarter of UK profit and of value at risk. Compare each city's two shares: where value at risk runs ahead of profit, the book is more fragile.
### Where the value at risk sits by segment
Where: the same SQL file
The same UK shares work for any grouping. Group by DA5's value segments to see where the money at risk sits.
1. Paste and run:
```sql
SELECT * FROM SEMANTIC_VIEW(SV_CUSTOMER_VALUE
    DIMENSIONS cust.value_segment
    METRICS cust.customers, cust.lifetime_value, share_of_uk_value_at_risk_pct, vs_uk_pct)
ORDER BY share_of_uk_value_at_risk_pct DESC;
```
Expect: **Save now** is a few percent of customers but about a third of the UK's value at risk.
**Preview note:** ask for the city (FIXED) comparisons and the UK (EXCLUDE) comparisons in separate queries. In the preview, mixing the two in one query can return wrong numbers.

### See how they behave as you slice the data
Where: this page
On a dashboard, people regroup and filter all the time. FIXED, INCLUDE and EXCLUDE react to that differently, and the order things happen in decides the answer.

1. Untick **City** and **Branch** one at a time and watch which columns change.
2. Tick only **Branch**, then switch **Leeds filter** between **Inside** and **After**.
3. Read the four numbered boxes: they show the order of operations for your current settings.

Explainer: lod-compare

Expect: the FIXED city column never moves; INCLUDE and EXCLUDE change with the grouping; with only Branch ticked, EXCLUDE is £30 with the filter inside and £42.86 with it after.

The order is always the same:
- filter inside the semantic view
- work out each metric at its own grain
- attach the results to the rows of your answer
- filter after

### Neighbourhoods against their city
Where: the same SQL file
This is the FIXED comparison again, with H3 hexagons instead of branches.
This is what the executive demo's lasso does by hand: an area against the rest of its city.
1. Paste and run:
```sql
SELECT * FROM SEMANTIC_VIEW(SV_CUSTOMER_VALUE
    DIMENSIONS cust.city, cust.neighbourhood
    METRICS cust.customers, cust.profit_per_customer, vs_city_pct)
WHERE city = 'London' AND customers >= 30
ORDER BY vs_city_pct DESC LIMIT 10;
```
Expect: London neighbourhoods (H3 hexagons) where customers are worth more than twice the London average

### Explain the gaps to the business
Where: this page
Before you share these comparisons, be ready for the first question: "why is that branch so different?"

1. Read the four cards.
2. Move the **C4** slider and watch a small branch's percentage swing.
3. Switch **Compare with** between **Leeds** and **UK**.

Explainer: lod-drivers

Expect: City Centre goes from well below Leeds to above it when one customer's profit changes.

**Tip:** the **Say it to an executive** line under each example is a sentence you can use in a meeting.

### Look at it in Semantic Studio
Where: Snowsight > **Catalog** > Database Explorer > BANKING_HOL > ANALYTICS > Semantic Views > **SV_CUSTOMER_VALUE**
1. Open the semantic view and find the LOD metrics (`avg_profit_per_customer`, `city_profit_per_customer`, `uk_profit`).
2. Read their definitions next to the ordinary metrics: the LOD clause is part of the governed definition, so every tool that queries the view gets the same answer.

### Give the agent a tool that uses your LOD metrics
Where: the same SQL file
Business users want to ask "how does Leeds compare with the UK?" in plain English, and get the same answer as the dashboard.

LOD metrics are a preview feature, and Cortex Analyst and Cortex Agents don't use them yet. Instead, give the agent a tool: a stored procedure that runs the LOD queries you just wrote and returns the rows.
- One set of definitions: the agent's numbers come from the same FIXED and EXCLUDE metrics as your SQL.
- The agent never works out its own average.
- Only known groupings are accepted, and the procedure runs with your own permissions.

1. Paste and run the stored procedure `CUSTOMER_VALUE_COMPARE`, then call it:
```sql
CREATE OR REPLACE PROCEDURE BANKING_HOL.ANALYTICS.CUSTOMER_VALUE_COMPARE(GROUP_BY VARCHAR, CITY VARCHAR DEFAULT NULL)
RETURNS VARIANT
LANGUAGE SQL
COMMENT = 'DA6 agent tool: LOD comparisons from SV_CUSTOMER_VALUE (against a city, or against the UK)'
EXECUTE AS CALLER
AS
$$
DECLARE
  dim VARCHAR;
  q VARCHAR;
  rs RESULTSET;
  out VARIANT;
BEGIN
  -- only known dimensions can be used, so nothing the user types reaches the SQL text
  dim := CASE LOWER(TRIM(COALESCE(:GROUP_BY, 'branch')))
           WHEN 'branch' THEN 'cust.branch'
           WHEN 'neighbourhood' THEN 'cust.neighbourhood'
           WHEN 'segment' THEN 'cust.segment'
           WHEN 'value_segment' THEN 'cust.value_segment'
           WHEN 'city' THEN 'cust.city'
         END;
  IF (dim IS NULL) THEN
    RETURN OBJECT_CONSTRUCT('error', 'group_by must be one of branch, neighbourhood, segment, value_segment, city');
  END IF;
  IF (NULLIF(TRIM(:CITY), '') IS NOT NULL) THEN
    IF (dim = 'cust.city') THEN dim := 'cust.branch'; END IF;
    q := 'SELECT ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY VS_CITY_PCT DESC) AS RESULT_ROWS FROM (
            SELECT * FROM SEMANTIC_VIEW(BANKING_HOL.ANALYTICS.SV_CUSTOMER_VALUE
              DIMENSIONS cust.city, ' || dim || '
              METRICS cust.customers, cust.profit_per_customer, city_profit_per_customer, vs_city_pct)
            WHERE city = ? AND customers >= 30)';
    rs := (EXECUTE IMMEDIATE :q USING (CITY));
  ELSE
    q := 'SELECT ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SHARE_OF_UK_VALUE_AT_RISK_PCT DESC) AS RESULT_ROWS FROM (
            SELECT * FROM SEMANTIC_VIEW(BANKING_HOL.ANALYTICS.SV_CUSTOMER_VALUE
              DIMENSIONS ' || dim || '
              METRICS cust.customers, cust.profit_per_customer, uk_profit_per_customer, vs_uk_pct,
                      share_of_uk_profit_pct, cust.value_at_risk, share_of_uk_value_at_risk_pct)
            WHERE customers >= 30)';
    rs := (EXECUTE IMMEDIATE :q);
  END IF;
  LET c CURSOR FOR rs;
  FOR r IN c DO
    out := r.RESULT_ROWS;
  END FOR;
  RETURN out;
END;
$$;
CALL BANKING_HOL.ANALYTICS.CUSTOMER_VALUE_COMPARE('branch', 'Leeds');
```
Expect: the Leeds branches with Leeds at about £213 a customer and Leeds Horsforth about double it, the same as the FIXED step

### Give business users the same answers in CoWork
Where: the same SQL file, then Snowflake CoWork
The agent gets one tool, **CompareCustomerValue**, which calls the procedure you just made. It is created in `SNOWFLAKE_INTELLIGENCE.AGENTS`, the schema Snowflake CoWork lists agents from.

1. Paste and run the agent:
```sql
CREATE OR REPLACE AGENT SNOWFLAKE_INTELLIGENCE.AGENTS.CUSTOMER_VALUE_ADVISOR
  COMMENT = 'DA6: compares branches, neighbourhoods and segments with their city and the UK, using the LOD metrics in SV_CUSTOMER_VALUE'
  PROFILE = '{"display_name": "Customer Value Advisor", "color": "blue"}'
  FROM SPECIFICATION
  $$
  models:
    orchestration: auto
  instructions:
    response: >
      You help a UK retail bank's customer value team. Give numbers in pounds, round percentages to whole
      numbers, and always say what each figure is compared with (the city average or the UK average).
      Show comparisons as a bar chart, sorted from highest to lowest.
    orchestration: >
      For any comparison with a city or with the UK, call CompareCustomerValue. Pass city to compare each
      group with that city; leave city empty to compare with the UK. Never work out a city or UK average yourself.
      Use code_execution only to build documents from results you already have.
    sample_questions:
      - question: "Which Leeds branches have the highest profit per customer, against the Leeds average?"
      - question: "How much of the UK's value at risk sits in each city?"
      - question: "Which value segments hold the most value at risk, against the UK?"
  tools:
    - tool_spec:
        type: "generic"
        name: "CompareCustomerValue"
        description: "Governed comparisons from the LOD metrics in SV_CUSTOMER_VALUE. With a city, returns each group in that city with profit per customer, the city's profit per customer and the difference in percent. Without a city, returns each group with profit per customer against the UK, share of UK profit and share of UK value at risk. Groups with fewer than 30 customers are left out."
        input_schema:
          type: object
          properties:
            group_by:
              type: string
              description: "One of branch, neighbourhood, segment, value_segment, city"
            city:
              type: string
              description: "A city name such as Leeds or London, or empty to compare with the UK"
          required: [group_by]
    - tool_spec:
        type: "code_execution"
        name: "code_execution"
  tool_resources:
    CompareCustomerValue:
      type: "procedure"
      identifier: "BANKING_HOL.ANALYTICS.CUSTOMER_VALUE_COMPARE"
      execution_environment:
        type: "warehouse"
        warehouse: "BANKING_WH"
    code_execution: {}
  $$;
SELECT SNOWFLAKE.CORTEX.DATA_AGENT_RUN('SNOWFLAKE_INTELLIGENCE.AGENTS.CUSTOMER_VALUE_ADVISOR',
  $${"messages":[{"role":"user","content":[{"type":"text","text":"Which Leeds branches have the highest profit per customer, against the Leeds average?"}]}]}$$) AS RESPONSE;
```
Expect: a response that calls **CompareCustomerValue** with Leeds and returns the same branch figures, with a chart

2. Open **Snowflake CoWork** and pick **Customer Value Advisor**.
3. Ask: *How much of the UK's value at risk sits in each city?*

Expect: a chart and a short answer, with London holding about a quarter of the UK's value at risk. The figures come from the tool, so they match your EXCLUDE query.

The agent answers with charts in the conversation. For a dashboard the team can open every week, build one in the Workspace next.

Tip: if **Customer Value Advisor** isn't in the agent picker, refresh CoWork. Agents created somewhere other than `SNOWFLAKE_INTELLIGENCE.AGENTS` never appear there.

### Start the dashboard from your own queries
Where: banking-hol-pack Workspace > **+ > Dashboard** (Preview), then the Cortex Code sidebar
Media: da6_start_dashboard.mp4 | + Add new > Dashboard > name it customer_value, then paste the prompt into its Cortex Code chat
You've already run the comparisons in this module, and the same queries are in `vignettes/da6_level_of_detail/da6.sql` in the Workspace. Build the dashboard from them, a piece at a time, the way you would for a real stakeholder.

1. Create a dashboard named `customer_value`.
2. Paste the prompt below into its Cortex Code chat.
```prompt
Using the /dashboard skill, build the open dashboard customer_value on the semantic view BANKING_HOL.ANALYTICS.SV_CUSTOMER_VALUE, reusing the LOD queries in vignettes/da6_level_of_detail/da6.sql in this workspace (the same queries I ran in this module). Don't ask me questions or show me a plan: build it now. Start with a scorecard for one city, default Leeds: customers, profit per customer and value at risk, each compared with the UK.
```
Expect: three tiles for Leeds, about 2,000 customers and £213 profit per customer, 8% below the UK.

Tip: if Cortex Code shows a plan (City filter, a shared city-against-UK datasource, three scorecards) and waits, approve it or reply "Go ahead".

Tip: if the scorecard shows 20,000 customers, it isn't filtered by city. Say: "The scorecard should show the selected city, not the whole UK."

### Add the city and branch comparisons
Where: the `customer_value` dashboard, Cortex Code sidebar
1. Paste the prompt below.
```prompt
Add a chart of each city's share of UK value at risk and UK profit, and a chart of the selected city's branches against the city average.
```
Expect: London with about a quarter of UK value at risk, and Leeds Horsforth about double the Leeds average.

These are your EXCLUDE and FIXED queries. The city shares chart ignores the selected city; the branch chart follows it.

### Make it easy to use
Where: the `customer_value` dashboard, Cortex Code sidebar
1. Paste the prompt below.
```prompt
Make the city a single selector that applies as soon as I pick a city, and use Snowflake colours: Snowflake Blue #29B5E8 and Mid Blue #11567F. Highlight the selected city in the city shares chart so it stands out from the others. In the branch chart, drop the city name from the branch labels (show "Horsforth", not "Leeds Horsforth") so the branch names are easy to read.
```
2. Switch the city to Manchester.

Expect: the scorecard and branch chart change straight away; the city shares chart stays the same, with Manchester highlighted, and the branches are labelled "Altrincham", "Stockport" and so on.

### Sign off the numbers
Where: the `customer_value` dashboard, Cortex Code sidebar
Before anyone else sees it, check the dashboard says what your queries say.

1. Paste the prompt below.
```prompt
Check every tile against the queries in vignettes/da6_level_of_detail/da6.sql and tell me if any number doesn't match.
```
Expect: every tile matches. If one doesn't, ask Cortex Code to fix that tile and check again.

**Tip:** column names from `SEMANTIC_VIEW()` are the metric names, for example `PROFIT_PER_CUSTOMER`. A tile that fails with "invalid identifier" usually used a different name.

### Publish the dashboard to CoWork
Where: the open `customer_value` dashboard > **Share**
Media: da6_publish_dashboard.mp4 | The finished customer_value dashboard > Share > Who has access: HOL_PARTICIPANT, Can view > Create
1. Under **Who has access**, add the role **HOL_PARTICIPANT** with **Can view**.
2. Click **Create**. The link is copied to your clipboard.
3. Open the link. The dashboard opens in **CoWork**.

Expect: the published dashboard in CoWork and under **Projects > Artifacts**.

### Ask about the dashboard in CoWork
Where: Snowflake CoWork > **Artifacts** > **customer_value**
Media: da6_cowork_dashboard.mp4 | CoWork > Artifacts > customer_value > Ask a follow-up about this dashboard
Paste: the **Ask a follow-up about this dashboard** box under the dashboard, with **Customer Value Advisor** selected
A relationship manager looking at the dashboard can ask a question about it without leaving CoWork.

1. Open **Artifacts** and pick **customer_value**.
2. Check **Customer Value Advisor** is the agent under the follow-up box.
3. Paste the question below and press **Enter**.
```prompt
Which Leeds branches are furthest below the city average, and how many customers do they have?
```
Expect: Leeds City Centre (about 70% below Leeds, 57 customers), Headingley and Pudsey, the same figures as the branch chart. The agent gets them from your LOD tool, so the dashboard and the answer agree.

Business users get the dashboard and the agent side by side, both on the same LOD definitions.

## Check your work
- `SV_CUSTOMER_VALUE` exists with INCLUDE, FIXED and EXCLUDE metrics
- The Leeds branch comparison gives every branch the same city figure
- `CUSTOMER_VALUE_COMPARE` returns the Leeds branches against the Leeds average
- `CUSTOMER_VALUE_ADVISOR` answers in CoWork using the tool
- The `customer_value` dashboard is published to CoWork, with the same figures as your queries

## In your bank
- **Bring your Tableau or Power BI logic with you.** LOD expressions in a semantic view mean the "per customer", "against the region" and "share of total" logic lives once, in Snowflake, instead of in every workbook. Power BI DAX measures can be imported with Autopilot.
- **Context filters still matter.** Decide where a filter belongs (inside the semantic view query, or after it) the same way you decide what is a context filter in Tableau.
- **Agents next.** When Cortex Analyst supports LOD metrics, the agent can query the semantic view directly. Until then, a stored procedure tool keeps the agent on the same LOD definitions as everyone else.
- **Performance.** At scale, materialize the semantic view's busiest metrics so dashboards and agents don't recompute them on every question.
