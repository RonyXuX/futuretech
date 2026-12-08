-- Spending points at checkout (decided 2026-12-08): 100 points = $1, at least 500 points, at most 20% of
-- the items; earned points become usable some days after delivery (futuretech.points.pending-days).

-- subtotal = the items; total_amount keeps its meaning: what the customer paid (subtotal - points discount)
ALTER TABLE orders
    ADD COLUMN subtotal_amount NUMERIC(10,2),
    ADD COLUMN points_used     INTEGER       NOT NULL DEFAULT 0 CHECK (points_used >= 0),
    ADD COLUMN points_discount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (points_discount >= 0),
    ADD COLUMN delivered_at    TIMESTAMP;
UPDATE orders SET subtotal_amount = total_amount;
ALTER TABLE orders ALTER COLUMN subtotal_amount SET NOT NULL;
-- the real delivery date of older orders is unknown; their order date is the closest we have
UPDATE orders SET delivered_at = created_at WHERE status = 'DELIVERED';

-- when the points can be spent; NULL = pending (the order isn't delivered yet).
-- Points earned before this rule existed stay usable.
ALTER TABLE point_transactions ADD COLUMN available_at TIMESTAMP;
UPDATE point_transactions SET available_at = created_at;
