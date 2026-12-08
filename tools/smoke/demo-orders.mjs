// Makes the store look busy for a demo: the three demo customers place recent orders through the real API,
// and the admin ships / delivers some of them. Run it on the morning of the demo, so "today" and
// "last 7 days" on the admin dashboard have sales (fixed dates in a migration would grow old).
// Usage: node tools/smoke/demo-orders.mjs [baseUrl] [--orders=15]
//   ADMIN_EMAIL / ADMIN_PASSWORD must be in the environment (read from .env by the caller; never printed).
// Unlike the smoke test this KEEPS its orders (stock goes down, points go up, warranties are created).

import { BASE, Session } from './api-session.mjs';

const ORDERS = Number(process.argv.find((a) => a.startsWith('--orders='))?.split('=')[1] ?? 15);
const CUSTOMERS = [
  { email: 'lina.haddad@example.com', fullName: 'Lina Haddad', address: '12 Hamra Street', city: 'Beirut' },
  { email: 'omar.khalil@example.com', fullName: 'Omar Khalil', address: '4 Riad El Solh Avenue', city: 'Tripoli' },
  { email: 'sara.mansour@example.com', fullName: 'Sara Mansour', address: '27 Main Road', city: 'Byblos' },
];
const DEMO_PASSWORD = 'Demo@2026';
const CARD = { cardNumber: '4242 4242 4242 4242', expiry: '12/30', cvc: '123' };

// What a real store sells most: small items often, a big one now and then
const CATEGORY_WEIGHTS = {
  peripherals: 5, accessories: 4, storage: 3, memory: 3, 'graphics-cards': 2, processors: 2, laptops: 1,
  'power-supplies': 1, 'cpu-coolers': 1,
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function weightedCategory() {
  const entries = Object.entries(CATEGORY_WEIGHTS);
  let roll = Math.random() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [slug, weight] of entries) {
    roll -= weight;
    if (roll < 0) return slug;
  }
  return entries[0][0];
}

async function main() {
  const admin = new Session();
  const login = await admin.login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  if (login.status !== 200) throw new Error(`admin login failed (${login.status}); is .env loaded?`);

  // products with plenty of stock only, so the demo never sells something out by accident
  const pool = {};
  for (const slug of Object.keys(CATEGORY_WEIGHTS)) {
    const page = await admin.call('GET', `/api/admin/products?category=${slug}&active=true&size=100`);
    pool[slug] = (page.json?.content ?? []).filter((p) => p.stockQuantity >= 10);
  }

  const shoppers = [];
  for (const c of CUSTOMERS) {
    const s = new Session();
    const r = await s.login(c.email, DEMO_PASSWORD);
    if (r.status !== 200) throw new Error(`${c.email} login failed (${r.status})`);
    shoppers.push({ ...c, session: s, phone: r.json.user.phone ?? '+961 70 123 456' });
  }

  const placed = [];
  for (let i = 0; i < ORDERS; i++) {
    const who = shoppers[i % shoppers.length];
    const lines = new Map();
    const lineCount = 1 + Math.floor(Math.random() * 3);
    for (let n = 0; n < lineCount; n++) {
      const candidates = pool[weightedCategory()];
      if (!candidates?.length) continue;
      const product = pick(candidates);
      lines.set(product.id, Math.random() < 0.2 ? 2 : 1);
    }
    if (lines.size === 0) continue;
    const r = await who.session.call('POST', '/api/orders', {
      items: [...lines].map(([productId, quantity]) => ({ productId, quantity })),
      shipping: { fullName: who.fullName, address: who.address, city: who.city, phone: who.phone },
      payment: CARD,
    });
    if (r.status === 201) {
      placed.push(r.json);
      console.log(`  order #${r.json.id}  ${who.fullName.padEnd(13)} $${Number(r.json.totalAmount).toFixed(2)}`);
    } else {
      console.log(`  skipped an order for ${who.fullName}: ${r.status} ${r.json?.detail ?? ''}`);
    }
  }

  // a realistic mix: the newest third still waits to be shipped, the rest is shipped, half of that delivered
  const toMove = placed.slice(0, Math.floor(placed.length * 2 / 3));
  let shipped = 0;
  let delivered = 0;
  for (const [i, order] of toMove.entries()) {
    const s = await admin.call('PATCH', `/api/admin/orders/${order.id}/status`, { status: 'SHIPPED' });
    if (s.status !== 200) continue;
    shipped++;
    if (i % 2 === 0) {
      const d = await admin.call('PATCH', `/api/admin/orders/${order.id}/status`, { status: 'DELIVERED' });
      if (d.status === 200) delivered++;
    }
  }

  const revenue = placed.reduce((sum, o) => sum + Number(o.totalAmount), 0);
  console.log(`\n${placed.length} orders placed ($${revenue.toFixed(2)}): ${delivered} delivered, `
    + `${shipped - delivered} shipped, ${placed.length - shipped} waiting to ship.`);

  const dash = (await admin.call('GET', '/api/admin/dashboard')).json;
  console.log(`Dashboard now: today ${dash.today.orders} orders / $${dash.today.revenue}, `
    + `${dash.ordersToShip} to ship, ${dash.lowStock.length} low-stock products.`);
}

main().catch((e) => {
  console.error(`Stopped: ${e.message} (backend at ${BASE}?)`);
  process.exitCode = 1;
});
