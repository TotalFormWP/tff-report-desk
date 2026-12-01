// Small helpers for talking to Supabase as the signed-in trainer.
// Every query runs with the trainer's own login token, so the database's privacy
// rules (trainers see only their own clients; the owner sees everyone) always apply.

export async function getUser(env, token) {
  if (!token) return null;
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
  });
  return r.ok ? r.json() : null;
}

export async function sb(env, token, path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Supabase ${method} ${path.split('?')[0]} failed (${r.status}): ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const isId = id => /^[0-9a-f-]{36}$/i.test(String(id || ''));

// Loads one evaluation with its client, results, the baseline (for re-tests) and the trainer's profile.
export async function loadEvaluation(env, token, id) {
  if (!isId(id)) return null;
  const rows = await sb(env, token, `evaluations?id=eq.${id}&select=*,client:clients(*),results(*)`);
  const evaluation = rows && rows[0];
  if (!evaluation) return null;
  let baseline = null;
  if (evaluation.baseline_id) {
    const b = await sb(env, token, `evaluations?id=eq.${evaluation.baseline_id}&select=*,results(*)`);
    if (b && b[0]) baseline = { evaluation: b[0], results: b[0].results || [] };
  }
  const profiles = await sb(env, token, `profiles?id=eq.${evaluation.trainer_id}&select=full_name,credential,email`);
  return { evaluation, client: evaluation.client, results: evaluation.results || [], baseline, profile: profiles[0] || {} };
}
