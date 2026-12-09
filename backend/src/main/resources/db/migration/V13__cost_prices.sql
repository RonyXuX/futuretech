-- Cost prices, so the sales report can show profit (revenue - cost of the goods sold).
--
-- products.cost_price: what the store pays the supplier today (admin only, never shown in the shop).
-- order_items.unit_cost: copied at checkout like unit_price, so an old order keeps its real profit
-- when a cost changes later.
--
-- DEMO DATA: the costs below are ESTIMATED from typical retail margins per category (thin on CPUs and
-- graphics cards, wide on accessories), +-2 points per product so they are not all identical.
-- A real store would import its supplier invoices instead. See docs/data-sources.md.

CREATE TEMPORARY TABLE seed_margins (slug VARCHAR(100) PRIMARY KEY, margin NUMERIC(4, 2)) ON COMMIT DROP;
INSERT INTO seed_margins (slug, margin) VALUES
    ('processors', 0.10),
    ('graphics-cards', 0.11),
    ('laptops', 0.12),
    ('desktops', 0.13),
    ('motherboards', 0.14),
    ('storage', 0.17),
    ('memory', 0.18),
    ('power-supplies', 0.20),
    ('cases', 0.25),
    ('cpu-coolers', 0.25),
    ('peripherals', 0.32),
    ('accessories', 0.45);

ALTER TABLE products ADD COLUMN cost_price NUMERIC(10, 2);

UPDATE products p
SET cost_price = ROUND(p.price * (1 - m.margin - ((p.id % 5) - 2) * 0.01), 2)
FROM categories c
JOIN seed_margins m ON m.slug = c.slug
WHERE c.id = p.category_id;

ALTER TABLE products ALTER COLUMN cost_price SET NOT NULL;
ALTER TABLE products ADD CONSTRAINT products_cost_price_not_negative CHECK (cost_price >= 0);

ALTER TABLE order_items ADD COLUMN unit_cost NUMERIC(10, 2);

-- past demo orders: the same margin applied to the price they were sold at
UPDATE order_items i
SET unit_cost = ROUND(i.unit_price * (1 - m.margin - ((p.id % 5) - 2) * 0.01), 2)
FROM products p
JOIN categories c ON c.id = p.category_id
JOIN seed_margins m ON m.slug = c.slug
WHERE p.id = i.product_id;

ALTER TABLE order_items ALTER COLUMN unit_cost SET NOT NULL;
ALTER TABLE order_items ADD CONSTRAINT order_items_unit_cost_not_negative CHECK (unit_cost >= 0);
