// POST /api/summary {customer}: an AI summary of the evidence the viewer can see.
// The evidence is read with caller's rights first, so a restricted investigator's summary
// is built from masked text and can't reveal what the notes say.
import { isSarError } from '@snowflake/sar-sdk';
import { snowflake } from '@/lib/snowflake';
import { loadEvidence, RESTRICTED } from '@/lib/evidence';
import { WAREHOUSE } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { customer } = (await request.json().catch(() => ({}))) as { customer?: string };
  if (!customer) return Response.json({ error: 'No customer given.' }, { status: 400 });
  try {
    const { rows, identity } = await loadEvidence(customer);
    const readable = rows.filter((r) => r.TEXT && r.TEXT !== RESTRICTED);
    if (rows.length === 0) return Response.json({ summary: 'No case notes, SARs or complaints for this customer.', identity });
    if (readable.length === 0) return Response.json({ summary: 'The evidence text is restricted to full investigators, so there is nothing to summarise.', identity, restricted: true });
    const evidence = readable.map((r) => `${r.EVIDENCE_TYPE} ${r.REF_ID} (${r.EVIDENCE_DAY}, ${r.TOPIC ?? ''}): ${r.TEXT}`).join('\n').slice(0, 12000);
    const { rows: out } = await snowflake.query<{ S: string }>(
      `SELECT AI_COMPLETE('claude-sonnet-4-5', 'You are a UK bank fraud investigator. In 3 short bullet points, summarise what this evidence says about the customer: what happened, how much was lost, and anything that suggests they are a victim or involved. Plain English, no preamble, no markdown.\n\n' || ?)::VARCHAR AS S`,
      { binds: [evidence], warehouse: WAREHOUSE },
    );
    return Response.json({ summary: (out[0]?.S ?? '').replace(/\*\*/g, ''), identity, items: readable.length });
  } catch (e) {
    console.error(new Date().toISOString(), 'summary failed', e);
    const code = isSarError(e) ? e.details.errorCode : undefined;
    return Response.json({ error: code === '003001' ? 'The app is not allowed to use Cortex AI.' : 'The summary failed.' }, { status: 500 });
  }
}
