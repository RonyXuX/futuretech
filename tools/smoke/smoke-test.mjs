// End-to-end smoke test of the main API flows against a RUNNING backend (real DB).
// Usage: node tools/smoke/smoke-test.mjs [baseUrl] [--no-ai]
//   baseUrl defaults to http://localhost:8081
//   ADMIN_EMAIL / ADMIN_PASSWORD must be in the environment (read from .env by the caller; never printed).
// Leaves the DB as it found it: the test order is cancelled (stock + points back), the test build deleted,
// the restock undone. The test customer qa.tester@example.com is created once and reused.

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:8081';
const WITH_AI = !process.argv.includes('--no-ai');
const QA = { email: 'qa.tester@example.com', password: 'QaTester@2026', firstName: 'QA', lastName: 'Tester' };
const STAFF = { email: 'staff.demo@example.com', password: 'Staff@2026' };

let passed = 0;
const failures = [];

function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? `  -> ${detail}` : ''}`);
  }
}

/** One logged-in (or guest) browser: bearer token + the refresh cookie. */
class Session {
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

const brief = (r) => `${r.status} ${JSON.stringify(r.json)?.slice(0, 200)}`;

async function section(title, fn) {
  console.log(`\n${title}`);
  try {
    await fn();
  } catch (e) {
    check(`${title}: no crash`, false, e.message);
  }
}

// ---------------------------------------------------------------------------------------------------

const guest = new Session();
const customer = new Session();
const admin = new Session();
const lina = new Session();   // a demo customer, to check that other people's data stays hidden
let modelItems = [];        // a compatible, complete build taken from a shared ForgeAI model
let orderId = null;
let orderProduct = null;    // { id, stockBefore }

await section('Guest: catalog', async () => {
  const health = await guest.call('GET', '/api/health');
  check('health 200', health.status === 200, brief(health));

  const cats = await guest.call('GET', '/api/categories');
  check('categories listed', cats.status === 200 && cats.json.length >= 5, brief(cats));

  const all = await guest.call('GET', '/api/products?size=12');
  check('products page', all.status === 200 && all.json.content.length === 12, brief(all));
  check('about 171 active products', all.json.totalElements >= 160, `total ${all.json.totalElements}`);

  const cpus = await guest.call('GET', '/api/products?category=processors&sort=PRICE_ASC&size=50');
  const prices = cpus.json?.content.map((p) => Number(p.price)) ?? [];
  check('category filter + price sort', cpus.status === 200 && prices.length > 0
    && prices.every((p, i) => i === 0 || prices[i - 1] <= p), brief(cpus));

  const search = await guest.call('GET', '/api/products?search=ryzen');
  check('search finds Ryzen', search.status === 200 && search.json.totalElements > 0
    && search.json.content.every((p) => /ryzen/i.test(p.name + p.brand)), brief(search));

  const ranged = await guest.call('GET', '/api/products?minPrice=100&maxPrice=200&inStock=true');
  check('price range + in stock', ranged.status === 200 && ranged.json.content.every(
    (p) => Number(p.price) >= 100 && Number(p.price) <= 200 && p.inStock), brief(ranged));

  const brands = await guest.call('GET', '/api/products/brands?category=processors');
  check('brands of a category', brands.status === 200 && brands.json.length > 0, brief(brands));

  const id = all.json.content[0].id;
  const detail = await guest.call('GET', `/api/products/${id}`);
  check('product detail with specs', detail.status === 200 && detail.json.id === id, brief(detail));

  const missing = await guest.call('GET', '/api/products/999999');
  check('unknown product 404', missing.status === 404, brief(missing));

  const bad = await guest.call('GET', '/api/products?sort=NOPE');
  check('bad sort = 400, not 500', bad.status === 400, brief(bad));
});

await section('Guest: ForgeAI Models, check, optimize', async () => {
  const models = await guest.call('GET', '/api/models');
  check('shared models listed', models.status === 200 && models.json.content.length > 0, brief(models));

  for (const m of models.json?.content ?? []) {
    const d = await guest.call('GET', `/api/models/${m.id}`);
    if (d.status === 200 && d.json.available && d.json.report?.compatible && d.json.report?.complete) {
      modelItems = d.json.items.map((l) => ({ productId: l.productId, quantity: l.quantity }));
      check('model detail: compatible + complete', true);
      break;
    }
  }
  check('found an available model to reuse', modelItems.length > 0);

  const ok = await guest.call('POST', '/api/forge/check', { items: modelItems });
  check('check: model build compatible', ok.status === 200 && ok.json.compatible && ok.json.complete, brief(ok));

  const opt = await guest.call('POST', '/api/forge/optimize', { items: modelItems, useCase: 'GAMING' });
  check('optimize answers', opt.status === 200 && Array.isArray(opt.json.suggestions), brief(opt));
  if (opt.json?.optimized) {
    check('optimized build stays compatible', opt.json.optimized.report.compatible, brief(opt));
  }

  const empty = await guest.call('POST', '/api/forge/check', { items: [] });
  check('check: empty build = report (missing parts)', empty.status === 200 && empty.json.missingParts.length > 0,
    brief(empty));

  const recommendAsGuest = await guest.call('POST', '/api/forge/recommend', { budget: 1500, useCase: 'GAMING' });
  check('recommend as guest = 401', recommendAsGuest.status === 401, brief(recommendAsGuest));
});

await section('Account: register or log in the QA customer', async () => {
  let r = await customer.login(QA.email, QA.password);
  if (r.status === 401) {
    r = await customer.call('POST', '/api/auth/register', QA);
    check('register QA customer', r.status === 201 || r.status === 200, brief(r));
    if (r.json?.accessToken) customer.token = r.json.accessToken;
  } else {
    check('login QA customer', r.status === 200, brief(r));
  }
  check('refresh cookie set', customer.cookie !== null);

  const me = await customer.call('GET', '/api/me');
  check('/api/me = QA customer', me.status === 200 && me.json.email === QA.email && me.json.role === 'CUSTOMER',
    brief(me));

  const dup = await guest.call('POST', '/api/auth/register', QA);
  check('register same email = 409', dup.status === 409, brief(dup));

  const weak = await guest.call('POST', '/api/auth/register', { ...QA, email: 'weak@example.com', password: 'abc' });
  check('weak password = 400', weak.status === 400, brief(weak));

  const wrong = await guest.call('POST', '/api/auth/login', { email: QA.email, password: 'Wrong@2026x' });
  check('wrong password = 401', wrong.status === 401, brief(wrong));
  // the wrong try counts toward the lock; a good login resets it
  await customer.login(QA.email, QA.password);

  const forgot = await guest.call('POST', '/api/auth/forgot-password', { email: 'nobody@example.com' });
  check('forgot-password unknown email = 204', forgot.status === 204, brief(forgot));

  const upd = await customer.call('PUT', '/api/me', { firstName: 'QA', lastName: 'Tester', phone: '+961 70 000 000' });
  check('update profile', upd.status === 200 && upd.json.phone === '+961 70 000 000', brief(upd));
});

await section('Order: checkout, history, warranties, points, cancel', async () => {
  const pointsBefore = (await customer.call('GET', '/api/me')).json.pointsBalance;

  const cheap = await guest.call('GET', '/api/products?category=peripherals&inStock=true&sort=PRICE_ASC&size=1');
  const product = cheap.json?.content[0];
  check('found an in-stock product to buy', !!product, brief(cheap));

  admin.token = null;
  const adminLogin = await admin.login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  check('admin login (from .env)', adminLogin.status === 200 && adminLogin.json.user.role === 'ADMIN',
    `status ${adminLogin.status}`);
  const stockBefore = (await admin.call('GET', `/api/admin/products/${product.id}`)).json.stockQuantity;
  orderProduct = { id: product.id, stockBefore };

  const shipping = { fullName: 'QA Tester', address: '1 Test Street', city: 'Beirut', phone: '+961 70 000 000' };
  const card = { cardNumber: '4242 4242 4242 4242', expiry: '12/30', cvc: '123' };

  const badCard = await customer.call('POST', '/api/orders', {
    items: [{ productId: product.id, quantity: 2 }], shipping, payment: { ...card, cardNumber: '4242 4242 4242 4241' } });
  check('bad card number = 400 on payment.cardNumber', badCard.status === 400
    && JSON.stringify(badCard.json).includes('payment.cardNumber'), brief(badCard));

  const tooMany = await customer.call('POST', '/api/orders', {
    items: [{ productId: product.id, quantity: 11 }], shipping, payment: card });
  check('11 of one product = 400', tooMany.status === 400, brief(tooMany));

  const placed = await customer.call('POST', '/api/orders', {
    items: [{ productId: product.id, quantity: 2 }], shipping, payment: card });
  check('order placed (201)', placed.status === 201 && placed.json.status === 'PLACED', brief(placed));
  orderId = placed.json?.id;
  const total = Number(placed.json?.totalAmount);
  check('total = 2 x price', Math.abs(total - 2 * Number(product.price)) < 0.01, `${total} vs ${product.price}`);
  check('warranty end date on the line', !!placed.json?.items[0].warrantyExpiresOn, brief(placed));

  const list = await customer.call('GET', '/api/orders');
  check('order in my history', list.status === 200 && JSON.stringify(list.json).includes(`"id":${orderId}`), brief(list));

  const one = await customer.call('GET', `/api/orders/${orderId}`);
  check('order detail', one.status === 200 && one.json.id === orderId, brief(one));

  const me = await customer.call('GET', '/api/me');
  check('points +floor(total)', me.json.pointsBalance === pointsBefore + Math.floor(total),
    `${pointsBefore} -> ${me.json.pointsBalance}, total ${total}`);

  const stockAfter = (await admin.call('GET', `/api/admin/products/${product.id}`)).json.stockQuantity;
  check('stock -2', stockAfter === stockBefore - 2, `${stockBefore} -> ${stockAfter}`);

  const warranties = await customer.call('GET', '/api/me/warranties');
  check('warranty listed', warranties.status === 200
    && warranties.json.some((w) => w.orderId === orderId && w.status === 'ACTIVE'), brief(warranties));

  const points = await customer.call('GET', '/api/me/points');
  check('points history has the order', points.status === 200 && JSON.stringify(points.json).includes(`${orderId}`),
    brief(points));

  // someone else's order: the demo customer must not see it
  await lina.login('lina.haddad@example.com', 'Demo@2026');
  const foreign = await lina.call('GET', `/api/orders/${orderId}`);
  check("another customer's order = 404", foreign.status === 404, brief(foreign));

  // staff can see the order but not cancel it
  const staff = new Session();
  const staffLogin = await staff.login(STAFF.email, STAFF.password);
  if (staffLogin.status === 200) {
    const view = await staff.call('GET', `/api/admin/orders/${orderId}`);
    check('staff sees the order', view.status === 200, brief(view));
    const cancel = await staff.call('PATCH', `/api/admin/orders/${orderId}/status`, { status: 'CANCELLED' });
    check('staff cancel = 403', cancel.status === 403, brief(cancel));
    const dash = await staff.call('GET', '/api/admin/dashboard');
    check('staff dashboard without money', dash.status === 200 && dash.json.today === null
      && dash.json.topProducts.every((t) => t.revenue === null), brief(dash));
    const points403 = await staff.call('POST', `/api/admin/customers/${me.json.id}/points`, { amount: 5 });
    check('staff points adjust = 403', points403.status === 403, brief(points403));
    const order403 = await staff.call('POST', '/api/orders', { items: [{ productId: product.id, quantity: 1 }], shipping, payment: card });
    check('staff cannot shop (403)', order403.status === 403, brief(order403));
  } else {
    console.log(`  SKIP  staff checks (${STAFF.email} not in this DB: ${staffLogin.status})`);
  }

  const cancelled = await customer.call('POST', `/api/orders/${orderId}/cancel`);
  check('customer cancels (PLACED)', cancelled.status === 200 && cancelled.json.status === 'CANCELLED', brief(cancelled));
  const again = await customer.call('POST', `/api/orders/${orderId}/cancel`);
  check('cancel twice = 409', again.status === 409, brief(again));

  const meAfter = await customer.call('GET', '/api/me');
  check('points back', meAfter.json.pointsBalance === pointsBefore, `${pointsBefore} -> ${meAfter.json.pointsBalance}`);
  const stockBack = (await admin.call('GET', `/api/admin/products/${product.id}`)).json.stockQuantity;
  check('stock back', stockBack === stockBefore, `${stockBefore} -> ${stockBack}`);
});

let buildId = null;
await section('Saved builds + sharing', async () => {
  const saved = await customer.call('POST', '/api/builds', {
    name: 'QA smoke build', useCase: 'GAMING', items: modelItems, visibility: 'ANONYMOUS' });
  check('save shared build (201)', saved.status === 201, brief(saved));
  buildId = saved.json?.id;

  const list = await customer.call('GET', '/api/builds');
  check('in my builds', list.status === 200 && list.json.some((b) => b.id === buildId), brief(list));

  const one = await customer.call('GET', `/api/builds/${buildId}`);
  check('build detail with report', one.status === 200 && one.json.report.compatible, brief(one));

  const models = await guest.call('GET', '/api/models?size=50');
  const mine = models.json?.content.find((m) => m.id === buildId);
  check('shows in ForgeAI Models, anonymous', !!mine && mine.author === 'a FutureTech customer', brief(models));

  const broken = await customer.call('PUT', `/api/builds/${buildId}`, {
    name: 'QA smoke build', items: modelItems.slice(0, 1), visibility: 'ANONYMOUS' });
  check('sharing an incomplete build = 400', broken.status === 400, brief(broken));

  const priv = await customer.call('PUT', `/api/builds/${buildId}`, {
    name: 'QA smoke build (private)', items: modelItems, visibility: 'PRIVATE' });
  check('make private', priv.status === 200 && priv.json.visibility === 'PRIVATE', brief(priv));
  const gone = await guest.call('GET', `/api/models/${buildId}`);
  check('private build not public (404)', gone.status === 404, brief(gone));

  const foreign = await lina.call('GET', `/api/builds/${buildId}`);
  check("another customer's build = 404", foreign.status === 404, brief(foreign));

  const del = await customer.call('DELETE', `/api/builds/${buildId}`);
  check('delete (204)', del.status === 204, brief(del));
});

await section('ForgeAI (Gemini)', async () => {
  const quota = await customer.call('GET', '/api/forge/quota');
  check('quota', quota.status === 200 && quota.json.limit === 10, brief(quota));
  if (!WITH_AI) {
    console.log('  SKIP  recommend (--no-ai)');
    return;
  }
  if (quota.json?.remaining === 0) {
    console.log('  SKIP  recommend (no requests left this hour)');
    return;
  }
  console.log('  ...   asking Gemini for a $1500 gaming build (can take a minute)');
  const rec = await customer.call('POST', '/api/forge/recommend', { budget: 1500, useCase: 'GAMING' }, 180_000);
  check(`recommend 200 (${Math.round(rec.ms / 1000)} s)`, rec.status === 200, brief(rec));
  if (rec.status === 200) {
    const items = rec.json.build.items.map((l) => ({ productId: l.productId, quantity: l.quantity }));
    const re = await guest.call('POST', '/api/forge/check', { items });
    check('AI build re-checks compatible + complete', re.json.compatible && re.json.complete, brief(re));
    console.log(`        ${rec.json.build.name}: $${rec.json.build.report.totalPrice}, `
      + `${rec.json.tradeOffs.length} trade-offs (${rec.json.tradeOffSource})`);
  }
  const after = await customer.call('GET', '/api/forge/quota');
  check('quota went down by 1', after.json.remaining === quota.json.remaining - 1, brief(after));
});

await section('Admin', async () => {
  const dash = await admin.call('GET', '/api/admin/dashboard');
  check('dashboard with sales', dash.status === 200 && dash.json.today !== null, brief(dash));

  const orders = await admin.call('GET', `/api/admin/orders?search=%23${orderId}`);
  check('order search by #id', orders.status === 200 && orders.json.content.length === 1
    && orders.json.content[0].order.id === orderId, brief(orders));

  const byEmail = await admin.call('GET', '/api/admin/orders?search=qa.tester');
  check('order search by customer email', byEmail.status === 200 && byEmail.json.totalElements >= 1, brief(byEmail));

  const final = await admin.call('PATCH', `/api/admin/orders/${orderId}/status`, { status: 'SHIPPED' });
  check('cancelled order cannot ship (409)', final.status === 409, brief(final));

  const customers = await admin.call('GET', '/api/admin/customers?search=qa.tester');
  const qa = customers.json?.content?.[0];
  check('customer search', customers.status === 200 && qa?.email === QA.email, brief(customers));

  const detail = await admin.call('GET', `/api/admin/customers/${qa.id}`);
  check('customer detail with orders', detail.status === 200 && detail.json.orders.length >= 1, brief(detail));

  const plus = await admin.call('POST', `/api/admin/customers/${qa.id}/points`, { amount: 5 });
  const minus = await admin.call('POST', `/api/admin/customers/${qa.id}/points`, { amount: -5 });
  check('points +5 then -5', plus.status === 200 && minus.status === 200, `${brief(plus)} / ${brief(minus)}`);

  const products = await admin.call('GET', '/api/admin/products?active=false');
  check('hidden products list', products.status === 200 && products.json.totalElements >= 5, brief(products));

  const up = await admin.call('POST', `/api/admin/products/${orderProduct.id}/stock`, { amount: 1 });
  const down = await admin.call('POST', `/api/admin/products/${orderProduct.id}/stock`, { amount: -1 });
  check('restock +1 then -1', up.status === 200 && down.status === 200
    && down.json.stockQuantity === orderProduct.stockBefore, `${brief(up)} / ${brief(down)}`);

  const staffList = await admin.call('GET', '/api/admin/staff');
  check('staff list', staffList.status === 200 && Array.isArray(staffList.json), brief(staffList));

  const adminOrder = await admin.call('POST', '/api/orders', { items: [{ productId: orderProduct.id, quantity: 1 }] });
  check('admin cannot shop (403)', adminOrder.status === 403, brief(adminOrder));
});

await section('Security', async () => {
  const guestOrders = await guest.call('GET', '/api/orders');
  check('guest -> /api/orders = 401', guestOrders.status === 401, brief(guestOrders));

  const custAdmin = await customer.call('GET', '/api/admin/dashboard');
  check('customer -> admin = 403', custAdmin.status === 403, brief(custAdmin));

  const fake = new Session();
  fake.token = 'not.a.jwt';
  const forged = await fake.call('GET', '/api/me');
  check('bad token = 401', forged.status === 401, brief(forged));

  const oldToken = customer.token;
  const refreshed = await customer.call('POST', '/api/auth/refresh');
  check('refresh gives a new token', refreshed.status === 200 && refreshed.json.accessToken !== oldToken, brief(refreshed));
  customer.token = refreshed.json?.accessToken;

  const out = await customer.call('POST', '/api/auth/logout');
  check('logout', out.status === 204 || out.status === 200, brief(out));
  customer.cookie = null;
  const afterLogout = await customer.call('POST', '/api/auth/refresh');
  check('refresh after logout = 401', afterLogout.status === 401, brief(afterLogout));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log('Failed:\n - ' + failures.join('\n - '));
  process.exitCode = 1;
}
