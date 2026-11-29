// Server-only data access for the investigator app. Owner's rights (`snowflake`) for the
// queue, map and network, which every investigator may see; caller's rights for the case
// evidence and Ask answers, so the viewer's own access and masking apply.
import { snowflake } from '@/lib/snowflake';
import { withCaller } from '@/lib/run-as';
import { APPS, WAREHOUSE } from '@/lib/constants';

const wh = { warehouse: WAREHOUSE };

export type QueueRow = {
  MENTION_ID: string; SOURCE: string; NAME_AS_WRITTEN: string; TOWN: string;
  CANDIDATE_NAME: string | null; CANDIDATE_CITY: string | null; SCORE: string; SUGGESTED: string;
  CANDIDATE_FRAUD_CASES: string; DECISION: string | null; DECIDED_BY: string | null;
};

export const SUGGESTIONS = ['REVIEW', 'MATCH', 'NO_MATCH'] as const;
export type Suggestion = (typeof SUGGESTIONS)[number];

/** The queue for one suggested decision, with the latest decision recorded for each mention. */
export async function loadQueue(suggested: Suggestion) {
  const { rows } = await snowflake.query<QueueRow>(
    `SELECT q.MENTION_ID, q.SOURCE, q.NAME_AS_WRITTEN, q.TOWN, q.CANDIDATE_NAME, q.CANDIDATE_CITY,
            q.SCORE, q.SUGGESTED, q.CANDIDATE_FRAUD_CASES, d.DECISION, d.DECIDED_BY
     FROM ${APPS}.FRAUD_REVIEW_QUEUE q
     LEFT JOIN ${APPS}.MATCH_DECISIONS d ON d.MENTION_ID = q.MENTION_ID
     WHERE q.SUGGESTED = ?
     QUALIFY ROW_NUMBER() OVER (PARTITION BY q.MENTION_ID ORDER BY d.DECIDED_AT DESC NULLS LAST) = 1
     ORDER BY d.DECISION IS NOT NULL, q.CANDIDATE_FRAUD_CASES DESC, q.SCORE DESC`,
    { binds: [suggested], ...wh },
  );
  return rows;
}

export async function loadCounts() {
  const { rows } = await snowflake.query<{ SUGGESTED: string; N: string; OPEN: string }>(
    `SELECT q.SUGGESTED, COUNT(*) AS N, COUNT_IF(d.MENTION_ID IS NULL) AS OPEN
     FROM ${APPS}.FRAUD_REVIEW_QUEUE q
     LEFT JOIN (SELECT DISTINCT MENTION_ID FROM ${APPS}.MATCH_DECISIONS) d USING (MENTION_ID)
     GROUP BY 1`,
    wh,
  );
  return Object.fromEntries(rows.map((r) => [r.SUGGESTED, { n: Number(r.N), open: Number(r.OPEN) }]));
}

export type CaseRow = QueueRow & {
  SOURCE_DESCRIPTION: string; DOB_AS_WRITTEN: string; CANDIDATE_CUSTOMER_ID: string | null;
  CANDIDATE_DOB: string | null; DOB_MATCH: boolean | null; TOWN_MATCH: boolean | null; NAME_SIM: string | null;
  NOTE: string | null; DECIDED_AT: string | null;
};

export async function loadCase(mentionId: string) {
  const { rows } = await snowflake.query<CaseRow>(
    `SELECT q.*, d.DECISION, d.NOTE, d.DECIDED_BY, d.DECIDED_AT
     FROM ${APPS}.FRAUD_REVIEW_QUEUE q
     LEFT JOIN ${APPS}.MATCH_DECISIONS d ON d.MENTION_ID = q.MENTION_ID
     WHERE q.MENTION_ID = ?
     QUALIFY ROW_NUMBER() OVER (ORDER BY d.DECIDED_AT DESC NULLS LAST) = 1`,
    { binds: [mentionId], format: 'native', ...wh },
  );
  return rows[0] ?? null;
}

export async function loadHistory(customerId: string) {
  const { rows } = await snowflake.query<{ CASE_ID: string; FRAUD_TYPE: string; REPORTED: string; LOSS_GBP: string; DECISION: string; STATUS: string }>(
    `SELECT CASE_ID, FRAUD_TYPE, TO_CHAR(REPORTED_TS, 'DD Mon YYYY') AS REPORTED, LOSS_GBP, DECISION, STATUS
     FROM BANKING_HOL.RAW_DATA.RB_FRAUD_CASES WHERE CUSTOMER_ID = ? ORDER BY REPORTED_TS DESC`,
    { binds: [customerId], ...wh },
  );
  return rows;
}

export type MapData = {
  place: {
    MENTION_TOWN: string; MENTION_LAT: number | null; MENTION_LON: number | null; HOME_LAT: number | null; HOME_LON: number | null;
    HOME_BRANCH: string | null; BRANCH_LAT: number | null; BRANCH_LON: number | null; DRIVE_TO_BRANCH_MIN: number | null; MENTION_TO_HOME_KM: number | null;
  } | null;
  catchment: string | null;
  hexes: { H3: string; CUSTOMERS: number; GEOJSON: string }[];
  neighbours: { LAT: number; LON: number; LABEL: string }[];
};

/** Where the mention and candidate are: points, the home branch's 10-minute drive catchment,
 *  customer density in the hexagons around the candidate's home, and nearby scam victims. */
export async function loadMap(mentionId: string): Promise<MapData> {
  const opts = { binds: [mentionId], format: 'native' as const, ...wh };
  const [place, catchment, hexes, neighbours] = await Promise.all([
    snowflake.query<NonNullable<MapData['place']>>(
      `SELECT MENTION_TOWN, MENTION_LAT, MENTION_LON, HOME_LAT, HOME_LON, HOME_BRANCH, BRANCH_LAT, BRANCH_LON,
              DRIVE_TO_BRANCH_MIN, MENTION_TO_HOME_KM
       FROM ${APPS}.CASE_LOCATIONS WHERE MENTION_ID = ?`, opts),
    snowflake.query<{ GEOJSON: string }>(
      `SELECT ST_ASGEOJSON(i.CATCHMENT)::VARCHAR AS GEOJSON
       FROM ${APPS}.CASE_LOCATIONS l JOIN BANKING_HOL.RETAIL.BRANCH_ISOCHRONES i ON i.BRANCH_ID = l.HOME_BRANCH_ID
       WHERE l.MENTION_ID = ? AND i.PROFILE = 'driving-car' AND i.MINUTES = 10`, opts),
    snowflake.query<MapData['hexes'][number]>(
      `WITH ring AS (
         SELECT r.VALUE::VARCHAR AS H3
         FROM ${APPS}.CASE_LOCATIONS l, LATERAL FLATTEN(H3_GRID_DISK(l.HOME_H3_CELL, 4)) r
         WHERE l.MENTION_ID = ?)
       SELECT ring.H3, COUNT(c.CUSTOMER_ID) AS CUSTOMERS, ST_ASGEOJSON(H3_CELL_TO_BOUNDARY(ring.H3))::VARCHAR AS GEOJSON
       FROM ring LEFT JOIN BANKING_HOL.RAW_DATA.RB_CUSTOMERS c ON c.HOME_H3_CELL = ring.H3
       GROUP BY ring.H3`, opts),
    snowflake.query<MapData['neighbours'][number]>(
      `SELECT c.HOME_LAT AS LAT, c.HOME_LON AS LON, c.FIRST_NAME || ' ' || c.LAST_NAME AS LABEL
       FROM ${APPS}.FRAUD_REVIEW_QUEUE q
       JOIN ${APPS}.FRAUD_NETWORK_EDGES e ON e.SOURCE = q.CANDIDATE_CUSTOMER_ID AND e.EDGE_TYPE = 'NEIGHBOUR'
       JOIN BANKING_HOL.RAW_DATA.RB_CUSTOMERS c ON c.CUSTOMER_ID = e.TARGET
       WHERE q.MENTION_ID = ?`, opts),
  ]);
  return {
    place: place.rows[0] ?? null,
    catchment: catchment.rows[0]?.GEOJSON ?? null,
    hexes: hexes.rows.map((h) => ({ ...h, CUSTOMERS: Number(h.CUSTOMERS) })),
    neighbours: neighbours.rows,
  };
}

export type NetNode = { NODE_ID: string; NODE_TYPE: string; LABEL: string; DETAIL: string | null; AMOUNT_GBP: number | null; HOP: number };
export type NetEdge = { SOURCE: string; TARGET: string; EDGE_TYPE: string; AMOUNT_GBP: number | null };

/** The mention's network: two hops out from the mention, then one more from any mule
 *  account reached, capped so the graph stays readable. */
export async function loadNetwork(mentionId: string) {
  const { rows: edges } = await snowflake.query<NetEdge & { HOP: number }>(
    `WITH h1 AS (SELECT * FROM ${APPS}.FRAUD_NETWORK_EDGES WHERE SOURCE = ?),
     n1 AS (SELECT TARGET AS ID FROM h1),
     h2 AS (SELECT e.* FROM ${APPS}.FRAUD_NETWORK_EDGES e JOIN n1 ON e.SOURCE = n1.ID OR e.TARGET = n1.ID),
     n2 AS (SELECT SOURCE AS ID FROM h2 UNION SELECT TARGET FROM h2),
     h3 AS (SELECT e.* FROM ${APPS}.FRAUD_NETWORK_EDGES e JOIN n2 ON e.SOURCE = n2.ID
            WHERE e.EDGE_TYPE IN ('MOVED_ON', 'SAME_DEVICE') OR (e.EDGE_TYPE = 'PAID' AND e.TARGET IN (SELECT ID FROM n2)))
     SELECT SOURCE, TARGET, EDGE_TYPE, AMOUNT_GBP, MIN(HOP) AS HOP FROM (
       SELECT *, 1 AS HOP FROM h1 UNION ALL SELECT *, 2 FROM h2 UNION ALL SELECT *, 3 FROM h3)
     GROUP BY 1, 2, 3, 4
     ORDER BY HOP LIMIT 80`,
    { binds: [mentionId], format: 'native', ...wh },
  );
  const ids = [...new Set([mentionId, ...edges.flatMap((e) => [e.SOURCE, e.TARGET])])];
  if (ids.length === 0) return { nodes: [], edges: [] };
  const { rows: nodes } = await snowflake.query<Omit<NetNode, 'HOP'>>(
    `SELECT NODE_ID, NODE_TYPE, LABEL, DETAIL, AMOUNT_GBP FROM ${APPS}.FRAUD_NETWORK_NODES
     WHERE NODE_ID IN (SELECT VALUE::VARCHAR FROM TABLE(FLATTEN(PARSE_JSON(?))))`,
    { binds: [JSON.stringify(ids)], format: 'native', ...wh },
  );
  const hop = new Map<string, number>([[mentionId, 0]]);
  for (const e of edges) for (const id of [e.SOURCE, e.TARGET]) if (!hop.has(id)) hop.set(id, e.HOP);
  return { nodes: nodes.map((n) => ({ ...n, HOP: hop.get(n.NODE_ID) ?? 3 })), edges };
}

/** Who is looking: the signed-in investigator in a deployed app, the developer in a preview. */
export async function viewer() {
  return withCaller(async (client) => {
    const { rows } = await client.query<{ U: string }>('SELECT CURRENT_USER() AS U', wh);
    return { user: rows[0]?.U ?? 'unknown' };
  });
}
