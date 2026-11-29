// POST /api/ask {question}: Cortex Analyst answers a plain-English question from the
// SV_FRAUD_INVESTIGATIONS semantic view. The app sends the question to Analyst's REST API,
// then runs the SQL it writes with the viewer's rights and returns both.
import { isSarError } from '@snowflake/sar-sdk';
import { snowflake } from '@/lib/snowflake';
import { withCaller } from '@/lib/run-as';
import { SEMANTIC_VIEW, WAREHOUSE } from '@/lib/constants';

export const dynamic = 'force-dynamic';

type AnalystContent = { type: 'text'; text: string } | { type: 'sql'; statement: string } | { type: 'suggestions'; suggestions: string[] };

export async function POST(request: Request) {
  const { question } = (await request.json().catch(() => ({}))) as { question?: string };
  const text = (question ?? '').trim().slice(0, 500);
  if (!text) return Response.json({ error: 'Ask a question.' }, { status: 400 });

  let content: AnalystContent[];
  try {
    const res = await snowflake.fetch('/api/v2/cortex/analyst/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text }] }], semantic_view: SEMANTIC_VIEW, stream: false }),
      timeoutMs: 120_000,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error(new Date().toISOString(), 'analyst HTTP', res.status, body);
      return Response.json({ error: `Cortex Analyst returned HTTP ${res.status}.` }, { status: 502 });
    }
    content = body?.message?.content ?? [];
  } catch (e) {
    console.error(new Date().toISOString(), 'analyst failed', e);
    const local = isSarError(e) && /credential|oauth|pat|unsupported/i.test(String(e.code) + e.message);
    return Response.json({
      error: local
        ? 'The Ask panel needs the app to be deployed: Cortex Analyst only accepts the deployed app\u2019s own token.'
        : 'Cortex Analyst could not be reached.',
    }, { status: 502 });
  }

  const answer = content.filter((c): c is Extract<AnalystContent, { type: 'text' }> => c.type === 'text').map((c) => c.text).join('\n\n');
  const sql = content.find((c): c is Extract<AnalystContent, { type: 'sql' }> => c.type === 'sql')?.statement ?? null;
  const suggestions = content.find((c): c is Extract<AnalystContent, { type: 'suggestions' }> => c.type === 'suggestions')?.suggestions ?? [];
  if (!sql) return Response.json({ answer, sql: null, rows: [], columns: [], suggestions });

  try {
    const result = await withCaller(async (client) => {
      const { rows, columns } = await client.query<Record<string, unknown>>(`SELECT * FROM (${sql.replace(/;\s*$/, '')}) LIMIT 50`, { warehouse: WAREHOUSE });
      return { rows, columns: columns.map((c) => c.name) };
    });
    return Response.json({ answer, sql, suggestions, ...result });
  } catch (e) {
    console.error(new Date().toISOString(), 'analyst SQL failed', e);
    return Response.json({ answer, sql, rows: [], columns: [], suggestions, error: 'The SQL Cortex Analyst wrote could not run with your access.' });
  }
}
