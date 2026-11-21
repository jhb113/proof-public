// Isolated Auth transport fixture: exercises real Next routes and Supabase SDK,
// never connects to Supabase or changes an existing account.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { request } from '@playwright/test';

const origin = 'http://127.0.0.1:3018';
const user = { id: '33333333-3333-4333-8333-333333333333', aud: 'authenticated', role: 'authenticated', email: 'fixture@example.com', created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [] };
let delivery; let password = 'fixture-initial-password'; let updates = 0; let consumed = false; let refuseDelivery = 0; let recoveryRequests = 0;
const token = [Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now()/1000)+3600, iat: Math.floor(Date.now()/1000), session_id: 'fixture-session' })).toString('base64url'), 'fixture-signature'].join('.');
const session = () => ({ access_token: token, refresh_token: 'fixture-refresh-token', token_type: 'bearer', expires_in: 3600, user });
const auth = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  let raw = ''; for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname.endsWith('/recover')) {
    recoveryRequests++;
    if (refuseDelivery) return reply(refuseDelivery, { error_code: refuseDelivery === 429 ? 'over_email_send_rate_limit' : 'unexpected_failure', msg: 'Fixture transport rejected' });
    delivery = { ...body, redirect: url.searchParams.get('redirect_to') }; consumed = false;
    return reply(200, {});
  }
  if (url.pathname.endsWith('/token')) {
    if (url.searchParams.get('grant_type') === 'pkce') {
      if (consumed || body.auth_code !== 'valid-fixture-code' || createHash('sha256').update(body.code_verifier || '').digest('base64url') !== acceptedDelivery.code_challenge) return reply(400, { error_code: 'bad_code_verifier', msg: 'Invalid code' });
      consumed = true; return reply(200, session());
    }
    return body.password === password ? reply(200, session()) : reply(400, { msg: 'Invalid credentials' });
  }
  if (url.pathname.endsWith('/user')) {
    if (req.method === 'PUT') { password = body.password; updates++; user.updated_at = new Date().toISOString(); }
    return reply(200, user);
  }
  if (url.pathname.endsWith('/logout')) return process.env.PROOF_TEST_LOGOUT_FAILURE === '1' ? reply(503, { msg: 'Fixture logout unavailable' }) : reply(200, {});
  return reply(404, {});
});
auth.listen(54329, '127.0.0.1'); await once(auth, 'listening');
const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', '3018'], {
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54329', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture', NEXT_PUBLIC_SITE_URL: origin, NEXT_PUBLIC_PROOF_DEMO: '0', PROOF_WRITE_MAINTENANCE: '0', PROOF_RECOVERY_SECRET: randomBytes(48).toString('base64') }, stdio: 'ignore', windowsHide: true,
});
let client; let acceptedDelivery;
try {
  for (let attempt = 0; attempt < 90; attempt++) { try { if ((await fetch(origin + '/auth/forgot-password')).ok) break; } catch {} if (attempt === 89) throw Error('Fixture Next server unavailable'); await new Promise(resolve => setTimeout(resolve, 500)); }
  client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  const post = (path, data) => client.post(path, { data });
  const missing = await post('/api/auth/reset-password', { password: 'fixture-new-password', confirmPassword: 'fixture-new-password' }); assert.equal(missing.status(), 401);
  console.log('PASS: no recovery session cannot change a password');
  const known = await post('/api/auth/forgot-password', { email: user.email }); const knownBody = await known.json(); acceptedDelivery = delivery;
  assert.equal(known.status(), 202);
  const anonymous = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  const unknown = await anonymous.post('/api/auth/forgot-password', { data: { email: 'unknown@example.com' } }); assert.deepEqual(await unknown.json(), knownBody); await anonymous.dispose();
  assert.equal(new URL(acceptedDelivery.redirect).origin, origin);
  assert.match(new URL(acceptedDelivery.redirect).searchParams.get('sb_flow_id'), /^[a-zA-Z0-9_-]{8,64}$/);
  console.log('PASS: generic account response and fixed callback origin');
  const callsBefore = recoveryRequests;
  assert.equal((await post('/api/auth/forgot-password', { email: user.email })).status(), 429); assert.equal(recoveryRequests, callsBefore);
  const state = await client.storageState(); const pkceBefore = state.cookies.filter(cookie => cookie.name !== 'proof-recovery-wait');
  await client.dispose(); client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin }, storageState: { ...state, cookies: pkceBefore } });
  refuseDelivery = 429;
  const refused = await post('/api/auth/forgot-password', { email: user.email }); assert.equal(refused.status(), 202); assert.deepEqual(await refused.json(), knownBody);
  for (const cookie of pkceBefore) assert.deepEqual((await client.storageState()).cookies.find(value => value.name === cookie.name), cookie);
  assert.ok((await (await client.get('/api/auth/forgot-password')).json()).retryAfterSeconds > 0);
  const afterRefusal = await client.storageState();
  await client.dispose(); client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin }, storageState: { ...afterRefusal, cookies: afterRefusal.cookies.filter(cookie => cookie.name !== 'proof-recovery-wait') } });
  refuseDelivery = 503;
  const unavailable = await post('/api/auth/forgot-password', { email: user.email }); assert.equal(unavailable.status(), 202); assert.deepEqual(await unavailable.json(), knownBody);
  for (const cookie of pkceBefore) assert.deepEqual((await client.storageState()).cookies.find(value => value.name === cookie.name), cookie);
  for (let retry=0; retry<5; retry++) {
    const previousState = await client.storageState(); await client.dispose();
    client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin }, storageState: { ...previousState, cookies: previousState.cookies.filter(cookie => cookie.name !== 'proof-recovery-wait') } });
    assert.equal((await post('/api/auth/forgot-password', { email: user.email })).status(), 202);
  }
  console.log('PASS: repeated failed requests cannot evict the first link verifier; success/rejection responses remain identical');
  const capState = await client.storageState(); await client.dispose();
  client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin }, storageState: { ...capState, cookies: capState.cookies.filter(cookie => cookie.name !== 'proof-recovery-wait') } });
  const beforeCap = recoveryRequests;
  assert.equal((await post('/api/auth/forgot-password', { email: user.email })).status(), 429);
  assert.equal(recoveryRequests,beforeCap);
  assert.ok((await (await client.get('/api/auth/forgot-password')).json()).retryAfterSeconds > 3500);
  refuseDelivery = 0;
  console.log('PASS: local cooldown skips mail; per-address failure is not presented as delivery success');
  const callback = new URL(acceptedDelivery.redirect); callback.searchParams.set('code', 'valid-fixture-code');
  const result = await client.get(callback.toString(), { maxRedirects: 0 }); assert.equal(result.status(), 307); assert.equal(result.headers().location, origin + '/auth/reset-password');
  assert.equal((await client.get('/api/auth/reset-password')).status(), 200);
  const replayState = await client.storageState();
  const mismatch = await post('/api/auth/reset-password', { password: 'fixture-new-password', confirmPassword: 'different-password' }); assert.equal(mismatch.status(), 400); assert.equal(updates, 0);
  const change = await post('/api/auth/reset-password', { password: 'fixture-new-password', confirmPassword: 'fixture-new-password' }); assert.equal(change.status(), 200); assert.equal(updates, 1);
  console.log('PASS: real SDK PKCE exchange, confirmed input, updateUser and local sign-out');
  const replay = await request.newContext({ baseURL: origin, storageState: replayState, extraHTTPHeaders: { origin } });
  assert.equal((await replay.post('/api/auth/reset-password', { data: { password: 'fixture-replay-password', confirmPassword: 'fixture-replay-password' } })).status(), 401); await replay.dispose();
  assert.match((await client.get(callback.toString(), { maxRedirects: 0 })).headers().location, /\/auth\/forgot-password\?error=(browser|expired|recovery)$/);
  const login = await post('/api/auth/login', { email: user.email, password: 'fixture-new-password' }); assert.equal(login.status(), 200);
  assert.equal((await post('/api/auth/reset-password', { password: 'fixture-new-password', confirmPassword: 'fixture-new-password' })).status(), 401);
  console.log('PASS: used code, replayed grant and ordinary login rejected; new password login succeeds');
} finally {
  if (client) await client.dispose(); next.kill(); auth.close();
}
