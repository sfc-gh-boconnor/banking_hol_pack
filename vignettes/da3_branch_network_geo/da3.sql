-- =====================================================
-- VIGNETTE DA3: BRANCH NETWORK AND CATCHMENT ANALYSIS   (~45 min)
-- Persona:  Data Analyst (Retail Banking)
-- Question: "Which branches could we consolidate, who absorbs their
--            customers, and how much longer would those customers travel?"
-- Prereq:   C1 only. Uses BANKING_HOL.RETAIL (setup/07_retail_geo_seed.sql),
--           including real road-network travel times and catchments that were
--           precomputed with OpenRouteService on Snowpark Container Services.
-- In the lab you build this in a Workspace Notebook (da3_branch_network)
-- with Cortex Code; this file is the reference SQL for each cell.
-- =====================================================

USE ROLE HOL_PARTICIPANT;
USE WAREHOUSE BANKING_WH;
USE SCHEMA BANKING_HOL.ANALYTICS;

-- -----------------------------------------------------
-- DA3.1 Map the network (notebook: SQL cell, then Chart > Map > Lat / Lon)
-- -----------------------------------------------------
SELECT 'Branch' AS SITE, BRANCH_NAME AS NAME, CITY, FORMAT, LAT::FLOAT AS LAT, LON::FLOAT AS LON
FROM BANKING_HOL.RETAIL.BRANCHES
UNION ALL
SELECT 'ATM', ATM_ID, NULL, NULL, LAT::FLOAT, LON::FLOAT
FROM BANKING_HOL.RETAIL.ATMS WHERE SITE_TYPE = 'STANDALONE';

-- -----------------------------------------------------
-- DA3.2 Leeds drive-time catchments (notebook: SQL cell, then Chart > Map >
-- Geography). ORS isochrones + ST_WITHIN
-- -----------------------------------------------------
SELECT b.BRANCH_NAME, ANY_VALUE(i.CATCHMENT) AS CATCHMENT,
       ROUND(ST_AREA(ANY_VALUE(i.CATCHMENT)) / 1e6, 1) AS CATCHMENT_KM2,
       COUNT(c.CUSTOMER_ID) AS CUSTOMERS_IN_CATCHMENT
FROM BANKING_HOL.RETAIL.BRANCH_ISOCHRONES i
JOIN BANKING_HOL.RETAIL.BRANCHES b USING (BRANCH_ID)
LEFT JOIN BANKING_HOL.RETAIL.RETAIL_CUSTOMERS c
  ON c.CITY = 'Leeds' AND ST_WITHIN(c.HOME_LOCATION, i.CATCHMENT)
WHERE i.PROFILE = 'driving-car' AND i.MINUTES = 10 AND b.CITY = 'Leeds'
GROUP BY b.BRANCH_NAME  -- GEOGRAPHY can't be a GROUP BY key
ORDER BY CUSTOMERS_IN_CATCHMENT DESC;

-- -----------------------------------------------------
-- DA3.3 Nearest branch by real drive time: each customer's fastest and
-- second-fastest branch from the ORS matrix (by the customer's H3 cell)
-- -----------------------------------------------------
CREATE OR REPLACE TABLE CUSTOMER_NEAREST_BRANCH AS
WITH ranked AS (
    SELECT c.CUSTOMER_ID, t.BRANCH_ID, t.DURATION_S / 60 AS DRIVE_MIN, t.DISTANCE_M / 1000 AS DRIVE_KM,
           ROW_NUMBER() OVER (PARTITION BY c.CUSTOMER_ID ORDER BY t.DURATION_S) AS RN
    FROM BANKING_HOL.RETAIL.RETAIL_CUSTOMERS c
    JOIN BANKING_HOL.RETAIL.BRANCH_CELL_TRAVEL t
      ON t.H3_CELL = c.HOME_H3_CELL AND t.PROFILE = 'driving-car'
    JOIN BANKING_HOL.RETAIL.BRANCHES b ON b.BRANCH_ID = t.BRANCH_ID AND b.CITY = c.CITY
    QUALIFY RN <= 2
),
walk AS (
    SELECT c.CUSTOMER_ID, MIN(t.DURATION_S) / 60 AS NEAREST_WALK_MIN
    FROM BANKING_HOL.RETAIL.RETAIL_CUSTOMERS c
    JOIN BANKING_HOL.RETAIL.BRANCH_CELL_TRAVEL t ON t.H3_CELL = c.HOME_H3_CELL AND t.PROFILE = 'foot-walking'
    GROUP BY 1
)
SELECT c.CUSTOMER_ID, c.CITY, c.AGE_BAND, c.SEGMENT, c.DIGITAL_ACTIVE,
       MAX(IFF(r.RN = 1, r.BRANCH_ID, NULL))          AS NEAREST_BRANCH_ID,
       ROUND(MAX(IFF(r.RN = 1, r.DRIVE_MIN, NULL)), 1) AS NEAREST_DRIVE_MIN,
       ROUND(MAX(IFF(r.RN = 1, r.DRIVE_KM, NULL)), 2)  AS NEAREST_DRIVE_KM,
       MAX(IFF(r.RN = 2, r.BRANCH_ID, NULL))          AS SECOND_BRANCH_ID,
       ROUND(MAX(IFF(r.RN = 2, r.DRIVE_MIN, NULL)), 1) AS SECOND_DRIVE_MIN,
       ROUND(ANY_VALUE(w.NEAREST_WALK_MIN), 1)        AS NEAREST_WALK_MIN
FROM BANKING_HOL.RETAIL.RETAIL_CUSTOMERS c
JOIN ranked r USING (CUSTOMER_ID)
LEFT JOIN walk w USING (CUSTOMER_ID)
GROUP BY c.CUSTOMER_ID, c.CITY, c.AGE_BAND, c.SEGMENT, c.DIGITAL_ACTIVE;

-- -----------------------------------------------------
-- DA3.4 Overlapping catchments: branch pairs whose 10 minute drive
-- catchments overlap most (ST_INTERSECTION of the isochrones)
-- -----------------------------------------------------
SELECT * FROM (
SELECT a.CITY, a.BRANCH_NAME AS BRANCH_A, b.BRANCH_NAME AS BRANCH_B,
       ROUND(ST_DISTANCE(a.LOCATION, b.LOCATION) / 1000, 2) AS STRAIGHT_LINE_KM,
       ROUND(ST_AREA(ST_INTERSECTION(ia.CATCHMENT, ib.CATCHMENT)) / LEAST(ST_AREA(ia.CATCHMENT), ST_AREA(ib.CATCHMENT)) * 100) AS OVERLAP_PCT
FROM BANKING_HOL.RETAIL.BRANCHES a
JOIN BANKING_HOL.RETAIL.BRANCHES b ON a.CITY = b.CITY AND a.BRANCH_ID < b.BRANCH_ID
JOIN BANKING_HOL.RETAIL.BRANCH_ISOCHRONES ia ON ia.BRANCH_ID = a.BRANCH_ID AND ia.PROFILE = 'driving-car' AND ia.MINUTES = 10
JOIN BANKING_HOL.RETAIL.BRANCH_ISOCHRONES ib ON ib.BRANCH_ID = b.BRANCH_ID AND ib.PROFILE = 'driving-car' AND ib.MINUTES = 10
) WHERE OVERLAP_PCT >= 80
ORDER BY OVERLAP_PCT DESC, STRAIGHT_LINE_KM;

-- -----------------------------------------------------
-- DA3.5 Customer density with H3 (notebook: SQL cell, then Chart > Map > H3).
-- Resolution 8, ~0.7 km2 cells
-- -----------------------------------------------------
SELECT HOME_H3_CELL AS H3_CELL, COUNT(*) AS CUSTOMERS
FROM BANKING_HOL.RETAIL.RETAIL_CUSTOMERS
WHERE CITY = 'Cardiff'
GROUP BY HOME_H3_CELL
ORDER BY CUSTOMERS DESC;

-- -----------------------------------------------------
-- DA3.6 Closure impact: if a branch closes, its customers move to their
-- second-fastest branch. Added drive time, lost walk-in access, cost saved.
-- -----------------------------------------------------
CREATE OR REPLACE TABLE BRANCH_CLOSURE_IMPACT AS
WITH visits AS (
    SELECT BRANCH_ID, COUNT(*) AS VISITS_12M FROM BANKING_HOL.RETAIL.BRANCH_VISITS GROUP BY 1
),
walk_after AS (
    -- walking time to the receiving branch for each customer
    SELECT n.CUSTOMER_ID, t.DURATION_S / 60 AS WALK_MIN_AFTER
    FROM CUSTOMER_NEAREST_BRANCH n
    JOIN BANKING_HOL.RETAIL.RETAIL_CUSTOMERS c USING (CUSTOMER_ID)
    JOIN BANKING_HOL.RETAIL.BRANCH_CELL_TRAVEL t
      ON t.H3_CELL = c.HOME_H3_CELL AND t.BRANCH_ID = n.SECOND_BRANCH_ID AND t.PROFILE = 'foot-walking'
),
moved AS (
    SELECT n.NEAREST_BRANCH_ID AS BRANCH_ID,
           COUNT(*) AS CUSTOMERS,
           ROUND(AVG(n.SECOND_DRIVE_MIN - n.NEAREST_DRIVE_MIN), 1) AS AVG_ADDED_DRIVE_MIN,
           ROUND(APPROX_PERCENTILE(n.SECOND_DRIVE_MIN - n.NEAREST_DRIVE_MIN, 0.9), 1) AS P90_ADDED_DRIVE_MIN,
           COUNT_IF(n.NEAREST_WALK_MIN <= 15 AND COALESCE(w.WALK_MIN_AFTER, 999) > 15) AS LOSE_WALK_IN_ACCESS,
           COUNT_IF(NOT n.DIGITAL_ACTIVE OR n.AGE_BAND = '75+') AS VULNERABLE_CUSTOMERS,
           MODE(n.SECOND_BRANCH_ID) AS MAIN_RECEIVING_BRANCH_ID
    FROM CUSTOMER_NEAREST_BRANCH n
    LEFT JOIN walk_after w USING (CUSTOMER_ID)
    GROUP BY 1
)
SELECT b.BRANCH_ID, b.BRANCH_NAME, b.CITY, b.FORMAT, b.ANNUAL_COST_GBP AS ANNUAL_SAVING_GBP,
       COALESCE(v.VISITS_12M, 0) AS VISITS_12M,
       ROUND(b.ANNUAL_COST_GBP / NULLIF(v.VISITS_12M, 0), 2) AS COST_PER_VISIT_GBP,
       m.CUSTOMERS AS CUSTOMERS_AFFECTED, m.AVG_ADDED_DRIVE_MIN, m.P90_ADDED_DRIVE_MIN,
       m.LOSE_WALK_IN_ACCESS, m.VULNERABLE_CUSTOMERS, r.BRANCH_NAME AS MAIN_RECEIVING_BRANCH,
       CASE WHEN m.P90_ADDED_DRIVE_MIN >= 10 OR m.VULNERABLE_CUSTOMERS >= 200 THEN 'HIGH'
            WHEN m.P90_ADDED_DRIVE_MIN >= 4 OR m.LOSE_WALK_IN_ACCESS >= 100 THEN 'MEDIUM' ELSE 'LOW' END AS DISRUPTION_RISK
FROM BANKING_HOL.RETAIL.BRANCHES b
JOIN moved m ON m.BRANCH_ID = b.BRANCH_ID
LEFT JOIN visits v ON v.BRANCH_ID = b.BRANCH_ID
LEFT JOIN BANKING_HOL.RETAIL.BRANCHES r ON r.BRANCH_ID = m.MAIN_RECEIVING_BRANCH_ID;

SELECT BRANCH_NAME, CITY, ANNUAL_SAVING_GBP, COST_PER_VISIT_GBP, AVG_ADDED_DRIVE_MIN, P90_ADDED_DRIVE_MIN,
       LOSE_WALK_IN_ACCESS, VULNERABLE_CUSTOMERS, DISRUPTION_RISK, MAIN_RECEIVING_BRANCH
FROM BRANCH_CLOSURE_IMPACT
ORDER BY DISRUPTION_RISK = 'LOW' DESC, COST_PER_VISIT_GBP DESC
LIMIT 10;

-- -----------------------------------------------------
-- DA3.6a Risk on the map (notebook: SQL cell, then Chart > Map > Lat / Lon,
-- coloured by DISRUPTION_RISK)
-- -----------------------------------------------------
SELECT c.BRANCH_NAME, c.CITY, c.DISRUPTION_RISK, c.ANNUAL_SAVING_GBP, c.P90_ADDED_DRIVE_MIN,
       b.LAT::FLOAT AS LAT, b.LON::FLOAT AS LON
FROM BRANCH_CLOSURE_IMPACT c
JOIN BANKING_HOL.RETAIL.BRANCHES b USING (BRANCH_ID);

-- -----------------------------------------------------
-- DA3.6b Who else pays in here: small businesses, charities and clubs
-- that deposit cash at the counter. Same move-to-second-fastest rule.
-- -----------------------------------------------------
CREATE OR REPLACE TABLE BUSINESS_CLOSURE_IMPACT AS
WITH ranked AS (
    SELECT b.BUSINESS_ID, b.BUSINESS_TYPE, b.HOME_BRANCH_ID, b.TREASURER_DIGITAL, t.BRANCH_ID, t.DURATION_S / 60 AS DRIVE_MIN,
           ROW_NUMBER() OVER (PARTITION BY b.BUSINESS_ID ORDER BY t.DURATION_S) AS RN
    FROM BANKING_HOL.RETAIL.BUSINESS_CUSTOMERS b
    JOIN BANKING_HOL.RETAIL.BRANCH_CELL_TRAVEL t ON t.H3_CELL = b.HOME_H3_CELL AND t.PROFILE = 'driving-car'
),
per_business AS (
    SELECT BUSINESS_ID, ANY_VALUE(BUSINESS_TYPE) AS BUSINESS_TYPE, ANY_VALUE(TREASURER_DIGITAL) AS TREASURER_DIGITAL,
           ANY_VALUE(HOME_BRANCH_ID) AS BRANCH_ID,
           MAX(IFF(BRANCH_ID = HOME_BRANCH_ID, DRIVE_MIN, NULL)) AS HOME_DRIVE_MIN,
           MIN(IFF(BRANCH_ID <> HOME_BRANCH_ID, DRIVE_MIN, NULL)) AS NEXT_DRIVE_MIN
    FROM ranked GROUP BY 1
),
cash AS (SELECT BUSINESS_ID, SUM(CASH_GBP + CHEQUES_GBP) AS PAID_IN_GBP FROM BANKING_HOL.RETAIL.BUSINESS_CASH_DEPOSITS GROUP BY 1)
SELECT p.BRANCH_ID, br.BRANCH_NAME, br.CITY,
       COUNT(*) AS BUSINESSES,
       COUNT_IF(p.BUSINESS_TYPE = 'SMALL_BUSINESS') AS SMALL_BUSINESSES,
       COUNT_IF(p.BUSINESS_TYPE = 'CHARITY') AS CHARITIES,
       COUNT_IF(p.BUSINESS_TYPE = 'CLUB') AS CLUBS,
       COUNT_IF(NOT p.TREASURER_DIGITAL) AS TREASURER_NOT_DIGITAL,
       ROUND(SUM(c.PAID_IN_GBP)) AS CASH_PAID_IN_12M_GBP,
       ROUND(AVG(COALESCE(p.NEXT_DRIVE_MIN, 60) - p.HOME_DRIVE_MIN), 1) AS AVG_ADDED_DRIVE_MIN,
       COUNT_IF(p.HOME_DRIVE_MIN <= 20 AND COALESCE(p.NEXT_DRIVE_MIN, 999) > 20) AS BUSINESSES_OVER_20_MIN
FROM per_business p
JOIN BANKING_HOL.RETAIL.BRANCHES br ON br.BRANCH_ID = p.BRANCH_ID
LEFT JOIN cash c USING (BUSINESS_ID)
GROUP BY 1, 2, 3;

SELECT BRANCH_NAME, CITY, BUSINESSES, CHARITIES, CLUBS, TREASURER_NOT_DIGITAL, CASH_PAID_IN_12M_GBP, BUSINESSES_OVER_20_MIN
FROM BUSINESS_CLOSURE_IMPACT
ORDER BY BUSINESSES_OVER_20_MIN DESC LIMIT 5;

-- -----------------------------------------------------
-- DA3.7 Semantic view for Cortex Analyst, with map-ready location columns:
-- branch LAT/LON points, home H3 cells and catchment polygons as GeoJSON text
-- (a GEOGRAPHY column can't be a dimension: it can't be grouped by)
-- -----------------------------------------------------
CREATE OR REPLACE SEMANTIC VIEW SV_BRANCH_NETWORK
  TABLES (
    closures AS BANKING_HOL.ANALYTICS.BRANCH_CLOSURE_IMPACT
      PRIMARY KEY (BRANCH_ID)
      WITH SYNONYMS = ('branches', 'branch closures', 'consolidation candidates')
      COMMENT = 'One row per branch: what happens if it closes',
    sites AS BANKING_HOL.RETAIL.BRANCHES
      PRIMARY KEY (BRANCH_ID)
      COMMENT = 'Branch locations',
    catchments AS BANKING_HOL.RETAIL.BRANCH_ISOCHRONES
      PRIMARY KEY (BRANCH_ID, PROFILE, MINUTES)
      WITH SYNONYMS = ('isochrones', 'drive-time catchments')
      COMMENT = 'Area reachable from each branch within a 10 or 20 minute drive or a 15 minute walk (OpenRouteService)',
    customers AS BANKING_HOL.ANALYTICS.CUSTOMER_NEAREST_BRANCH
      PRIMARY KEY (CUSTOMER_ID)
      WITH SYNONYMS = ('retail customers', 'catchment')
      COMMENT = 'Each retail customer with their fastest and second-fastest branch by drive time',
    homes AS BANKING_HOL.RETAIL.RETAIL_CUSTOMERS
      PRIMARY KEY (CUSTOMER_ID)
      COMMENT = 'Customer home locations'
  )
  RELATIONSHIPS (
    closures (BRANCH_ID) REFERENCES sites,
    catchments (BRANCH_ID) REFERENCES closures,
    customers (NEAREST_BRANCH_ID) REFERENCES closures,
    customers (CUSTOMER_ID) REFERENCES homes
  )
  FACTS (
    closures.annual_saving_gbp AS ANNUAL_SAVING_GBP COMMENT = 'Annual running cost saved if the branch closes (GBP)',
    closures.visits_12m AS VISITS_12M COMMENT = 'Branch visits in the last 12 months',
    closures.cost_per_visit_gbp AS COST_PER_VISIT_GBP COMMENT = 'Annual cost divided by visits',
    closures.avg_added_drive_min AS AVG_ADDED_DRIVE_MIN WITH SYNONYMS = ('extra travel time') COMMENT = 'Average extra drive minutes to the next-fastest branch (OpenRouteService)',
    closures.p90_added_drive_min AS P90_ADDED_DRIVE_MIN COMMENT = '90th percentile extra drive minutes',
    closures.lose_walk_in_access AS LOSE_WALK_IN_ACCESS COMMENT = 'Customers who lose a branch within a 15 minute walk',
    closures.vulnerable_customers AS VULNERABLE_CUSTOMERS COMMENT = 'Affected customers who are 75+ or not digitally active',
    customers.nearest_drive_min AS NEAREST_DRIVE_MIN COMMENT = 'Drive minutes from home to the fastest branch',
    customers.nearest_walk_min AS NEAREST_WALK_MIN COMMENT = 'Walking minutes from home to the nearest branch'
  )
  DIMENSIONS (
    closures.branch_name AS BRANCH_NAME WITH SYNONYMS = ('branch') COMMENT = 'Branch name',
    closures.city AS CITY COMMENT = 'City',
    closures.format AS FORMAT COMMENT = 'FULL or EXPRESS branch',
    closures.disruption_risk AS DISRUPTION_RISK COMMENT = 'LOW, MEDIUM or HIGH service disruption if closed',
    closures.main_receiving_branch AS MAIN_RECEIVING_BRANCH COMMENT = 'Branch that absorbs most customers',
    sites.lat AS LAT::FLOAT COMMENT = 'Branch latitude: plot branches on a map with LAT and LON',
    sites.lon AS LON::FLOAT COMMENT = 'Branch longitude',
    catchments.profile AS PROFILE COMMENT = 'Travel mode: driving-car or foot-walking',
    catchments.minutes AS MINUTES COMMENT = 'Catchment size in minutes: 10 or 20 (driving-car), 15 (foot-walking)',
    catchments.catchment_geojson AS ST_ASGEOJSON(CATCHMENT)::STRING WITH SYNONYMS = ('catchment polygon', 'isochrone') COMMENT = 'Catchment polygon as GeoJSON: draw it on a map as a polygon',
    customers.age_band AS AGE_BAND COMMENT = 'Customer age band',
    customers.segment AS SEGMENT COMMENT = 'MASS, AFFLUENT or SMALL_BUSINESS',
    customers.digital_active AS DIGITAL_ACTIVE COMMENT = 'Customer uses digital banking',
    homes.home_h3_cell AS HOME_H3_CELL WITH SYNONYMS = ('hexagon', 'H3 cell') COMMENT = 'H3 resolution 8 cell (about 0.7 km2) of the customer home: count customers per cell for a density map'
  )
  METRICS (
    closures.total_saving_gbp AS SUM(closures.annual_saving_gbp) COMMENT = 'Total annual saving (GBP)',
    closures.branch_count AS COUNT(closures.branch_name) COMMENT = 'Number of branches',
    customers.customer_count AS COUNT(customers.customer_id) COMMENT = 'Number of customers',
    customers.avg_drive_min AS ROUND(AVG(customers.nearest_drive_min), 1) COMMENT = 'Average drive minutes to the fastest branch'
  )
  COMMENT = 'DA3 retail branch network and consolidation impact (OpenRouteService travel times), with map-ready locations'
;

SELECT * FROM SEMANTIC_VIEW(SV_BRANCH_NETWORK
  METRICS closures.total_saving_gbp, closures.branch_count
  DIMENSIONS closures.city, closures.disruption_risk)
ORDER BY CITY, DISRUPTION_RISK;

-- map-ready: customers per H3 cell in Cardiff, and the Leeds 10 minute catchments
SELECT * FROM SEMANTIC_VIEW(SV_BRANCH_NETWORK
  METRICS customers.customer_count DIMENSIONS homes.home_h3_cell, closures.city)
WHERE CITY = 'Cardiff' ORDER BY CUSTOMER_COUNT DESC LIMIT 5;
SELECT BRANCH_NAME, LEFT(CATCHMENT_GEOJSON, 60) AS POLYGON FROM SEMANTIC_VIEW(SV_BRANCH_NETWORK
  DIMENSIONS closures.branch_name, closures.city, catchments.profile, catchments.minutes, catchments.catchment_geojson)
WHERE CITY = 'Leeds' AND PROFILE = 'driving-car' AND MINUTES = 10;

-- -----------------------------------------------------
-- DA3.8 Branch network agent (in the lab: + > Agent > Create with CoCo)
-- -----------------------------------------------------
CREATE OR REPLACE AGENT BANKING_HOL.ANALYTICS.BRANCH_NETWORK_ADVISOR
  COMMENT = 'DA3: retail branch consolidation advisor'
  PROFILE = '{"display_name": "Branch Network Advisor", "color": "orange"}'
  FROM SPECIFICATION
  $$
  models:
    orchestration: auto
  instructions:
    response: >
      You advise a UK retail bank on its branch network. For a consolidation question, return:
      a ranked list of candidate branches with annual saving and cost per visit, the branch that
      absorbs their customers and the added drive time (average and p90 minutes), customers who
      lose walk-in access, the disruption risk and vulnerable customers affected, and a short
      90-day transition plan. Never recommend closing a HIGH disruption-risk branch without
      saying why and what mitigation is needed.
      When a question is about where things are, answer with a map: branches as points from LAT
      and LON (coloured by DISRUPTION_RISK when risk matters), drive-time catchments as polygons
      from CATCHMENT_GEOJSON, and customer density as H3 hexagons from HOME_H3_CELL coloured by
      customer count.
    orchestration: "Use the Analyst tool for every question about branches, closures, catchments, travel time, customers and locations."
    sample_questions:
      - question: "What is the consolidation opportunity in Leeds?"
      - question: "Show the Leeds branches on a map, coloured by disruption risk"
      - question: "Map the 10 minute drive catchments in Leeds"
      - question: "Show customer density in Cardiff as an H3 map"
      - question: "Which branch would be hardest to close, and why?"
  tools:
    - tool_spec:
        type: "cortex_analyst_text_to_sql"
        name: "Analyst"
        description: "Retail branch network: closure impact per branch (saving, visits, added drive time, lost walk-in access, disruption risk), customer catchments, and map-ready locations (branch LAT/LON, catchment polygons as GeoJSON, customer home H3 cells)."
  tool_resources:
    Analyst:
      semantic_view: "BANKING_HOL.ANALYTICS.SV_BRANCH_NETWORK"
      execution_environment:
        type: "warehouse"
        warehouse: "BANKING_WH"
  $$;

SELECT 'DA3 complete' AS STATUS;
