'use server';
// Recording a decision. The insert runs with the app's rights (investigators can't write
// MATCH_DECISIONS directly), and DECIDED_BY is the signed-in investigator, read with
// caller's rights, so the audit trail names the person, not the app.
import { revalidatePath } from 'next/cache';
import { isSarError } from '@snowflake/sar-sdk';
import { snowflake } from '@/lib/snowflake';
import { viewer } from '@/lib/data';
import { APPS, WAREHOUSE } from '@/lib/constants';

const DECISIONS = ['CONFIRMED', 'REJECTED', 'ESCALATED'] as const;

export type DecisionResult = { ok: true; decision: string; by: string } | { ok: false; error: string };

export async function recordDecision(_prev: DecisionResult | null, form: FormData): Promise<DecisionResult> {
  const mentionId = String(form.get('mentionId') ?? '');
  const customerId = String(form.get('customerId') ?? '') || null;
  const decision = String(form.get('decision') ?? '');
  const note = String(form.get('note') ?? '').slice(0, 1000) || null;
  if (!mentionId || !(DECISIONS as readonly string[]).includes(decision)) return { ok: false, error: 'Pick a decision.' };
  try {
    const { user } = await viewer();
    await snowflake.query(
      `INSERT INTO ${APPS}.MATCH_DECISIONS (MENTION_ID, CUSTOMER_ID, DECISION, NOTE, DECIDED_BY) VALUES (?, ?, ?, ?, ?)`,
      { binds: [mentionId, customerId, decision, note, user], warehouse: WAREHOUSE },
    );
    revalidatePath('/');
    return { ok: true, decision, by: user };
  } catch (e) {
    console.error(new Date().toISOString(), 'recordDecision failed', e);
    const code = isSarError(e) ? e.details.errorCode : undefined;
    return { ok: false, error: code === '003001' ? 'The app is not allowed to save decisions.' : 'Saving the decision failed. Try again.' };
  }
}
