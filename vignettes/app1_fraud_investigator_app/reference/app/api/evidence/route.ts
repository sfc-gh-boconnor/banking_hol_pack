// GET /api/evidence?customer=ID: the case evidence the viewer is allowed to read.
import { isSarError } from '@snowflake/sar-sdk';
import { loadEvidence } from '@/lib/evidence';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const customerId = new URL(request.url).searchParams.get('customer');
  if (!customerId) return Response.json({ error: 'No customer given.' }, { status: 400 });
  try {
    return Response.json(await loadEvidence(customerId));
  } catch (e) {
    console.error(new Date().toISOString(), 'evidence failed', e);
    const code = isSarError(e) ? e.details.errorCode : undefined;
    const error = code === '002003' || code === '003001'
      ? 'You do not have access to case evidence.'
      : 'Loading the evidence failed.';
    return Response.json({ error, code }, { status: 500 });
  }
}
