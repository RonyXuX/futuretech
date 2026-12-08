// Shared by the smoke test and the demo-orders script: one browser-like API session.

export const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:8081';

/** One logged-in (or guest) browser: bearer token + the refresh cookie. */
export class Session {
  token = null;
  cookie = null;

  async call(method, path, body, timeoutMs = 30_000) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (this.cookie) headers.Cookie = this.cookie;
    const started = Date.now();
    const res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    for (const c of res.headers.getSetCookie()) {
      const pair = c.split(';')[0];
      this.cookie = pair.endsWith('=') ? null : pair;   // an empty value = the server cleared it
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    return { status: res.status, json, ms: Date.now() - started, retryAfter: res.headers.get('Retry-After') };
  }

  async login(email, password) {
    let r = await this.call('POST', '/api/auth/login', { email, password });
    if (r.status === 429) {
      // the per-IP limit (10 logins a minute) is shared by every run from this machine: wait it out once
      const wait = Number(r.retryAfter ?? 60);
      console.log(`  ...   login limit reached, waiting ${wait} s`);
      await new Promise((done) => setTimeout(done, (wait + 1) * 1000));
      r = await this.call('POST', '/api/auth/login', { email, password });
    }
    if (r.status === 200) this.token = r.json.accessToken;
    return r;
  }
}
