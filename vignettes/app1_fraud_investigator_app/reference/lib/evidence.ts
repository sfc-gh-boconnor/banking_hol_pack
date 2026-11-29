// Server-only: the case evidence for a customer, read with the viewer's rights so
// MASK_CASE_TEXT applies: a restricted investigator sees that a note exists, not what it says.
import { withCaller } from '@/lib/run-as';
import { APPS, WAREHOUSE } from '@/lib/constants';

export type EvidenceRow = { EVIDENCE_TYPE: string; REF_ID: string; EVIDENCE_DAY: string; TOPIC: string | null; TEXT: string | null };

export async function loadEvidence(customerId: string) {
  return withCaller(async (client) => {
    const { rows } = await client.query<EvidenceRow>(
      `SELECT EVIDENCE_TYPE, REF_ID, TO_CHAR(EVIDENCE_TS, 'DD Mon YYYY') AS EVIDENCE_DAY, TOPIC, TEXT
       FROM ${APPS}.CASE_EVIDENCE WHERE CUSTOMER_ID = ? ORDER BY EVIDENCE_TS DESC LIMIT 20`,
      { binds: [customerId], warehouse: WAREHOUSE },
    );
    return { rows };
  });
}

export const RESTRICTED = '[restricted: full investigators only]';
