-- ============================================================
-- V8: "ForgeAI Models" (builds customers share in the shop) and brand pre-built desktops.
-- Decided with the owner (2026-12-02):
--   * Desktops = brand pre-built PCs (Dell, HP, Lenovo...). Specs and prices are realistic demo data.
--   * The five "FutureTech Forge" desktops were demo data made while building the store; they become
--     shared ForgeAI builds of real catalog parts (checked with POST /api/forge/check: compatible,
--     complete, no warnings). Their products are hidden, not deleted: an old demo order contains one.
-- ============================================================

-- 1. Who may see a saved build: only its owner (PRIVATE), or everyone in the shop under
--    "a FutureTech customer" (ANONYMOUS) or the owner's first name and last initial (NAMED).
ALTER TABLE saved_builds
    ADD COLUMN visibility VARCHAR(10) NOT NULL DEFAULT 'PRIVATE'
        CHECK (visibility IN ('PRIVATE', 'ANONYMOUS', 'NAMED')),
    ADD COLUMN shared_at  TIMESTAMP;   -- when it was last shared; NULL while private
CREATE INDEX idx_saved_builds_shared ON saved_builds(shared_at) WHERE visibility <> 'PRIVATE';

-- 2. Brand pre-built desktops
INSERT INTO products (sku, name, brand, description, image_url, price, stock_quantity, category_id,
                      product_type, warranty_months, performance_score, active, created_at) VALUES
    ('FT-DESK-006', 'Dell XPS Desktop', 'Dell', 'Compact all-rounder for work, creative apps and 1080p gaming. Intel Core Ultra 7 265, NVIDIA GeForce RTX 5060 Ti 8GB, 32 GB RAM, 1 TB SSD.', NULL, 1499.99, 8, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 56, TRUE, NOW()),
    ('FT-DESK-007', 'Alienware Area-51 Gaming Desktop', 'Dell', 'Flagship gaming tower for 4K. Intel Core Ultra 9 285K, NVIDIA GeForce RTX 5080 16GB, 32 GB RAM, 2 TB SSD.', NULL, 3499.99, 4, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 90, TRUE, NOW()),
    ('FT-DESK-008', 'HP OMEN 35L Gaming Desktop', 'HP', 'High-refresh 1440p gaming. AMD Ryzen 7 9700X, NVIDIA GeForce RTX 5070 12GB, 32 GB RAM, 1 TB SSD.', NULL, 1799.99, 7, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 68, TRUE, NOW()),
    ('FT-DESK-009', 'HP OmniDesk Desktop', 'HP', 'Quiet everyday desktop for home and office. Intel Core Ultra 5 225, Intel Graphics, 16 GB RAM, 512 GB SSD.', NULL, 699.99, 12, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 24, TRUE, NOW()),
    ('FT-DESK-010', 'Lenovo Legion Tower 5', 'Lenovo', '1440p gaming with room to upgrade. AMD Ryzen 7 9700X, NVIDIA GeForce RTX 5070 12GB, 32 GB RAM, 1 TB SSD.', NULL, 1699.99, 6, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 68, TRUE, NOW()),
    ('FT-DESK-011', 'Lenovo IdeaCentre Tower', 'Lenovo', 'Affordable family and study desktop. AMD Ryzen 5 8600G, Integrated AMD Radeon 760M, 16 GB RAM, 512 GB SSD.', NULL, 649.99, 10, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 24, TRUE, NOW()),
    ('FT-DESK-012', 'ASUS ROG G700 Gaming Desktop', 'ASUS', 'Top-tier gaming and streaming. Intel Core Ultra 9 285K, NVIDIA GeForce RTX 5080 16GB, 32 GB RAM, 2 TB SSD.', NULL, 3299.99, 4, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 89, TRUE, NOW()),
    ('FT-DESK-013', 'ASUS V500 Mini Tower', 'ASUS', 'Small, quiet desktop for office work. Intel Core i5-14400, Intel UHD Graphics 730, 16 GB RAM, 512 GB SSD.', NULL, 629.99, 9, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 22, TRUE, NOW()),
    ('FT-DESK-014', 'MSI MAG Aegis R2', 'MSI', 'Strong 1440p and entry 4K gaming. Intel Core Ultra 7 265F, NVIDIA GeForce RTX 5070 Ti 16GB, 32 GB RAM, 2 TB SSD.', NULL, 2299.99, 5, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 78, TRUE, NOW()),
    ('FT-DESK-015', 'MSI MAG Codex', 'MSI', 'Entry gaming at 1080p. AMD Ryzen 5 9600X, NVIDIA GeForce RTX 5060 8GB, 16 GB RAM, 1 TB SSD.', NULL, 1099.99, 8, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 44, TRUE, NOW()),
    ('FT-DESK-016', 'Acer Predator Orion 3000', 'Acer', 'Gaming tower for high settings at 1080p and 1440p. Intel Core i7-14700F, NVIDIA GeForce RTX 5060 Ti 16GB, 16 GB RAM, 1 TB SSD.', NULL, 1399.99, 6, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 54, TRUE, NOW()),
    ('FT-DESK-017', 'Acer Aspire TC', 'Acer', 'Budget desktop for browsing, school and office apps. Intel Core i5-14400, Intel UHD Graphics 730, 16 GB RAM, 512 GB SSD.', NULL, 599.99, 11, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 22, TRUE, NOW()),
    ('FT-DESK-018', 'Apple Mac mini (M4)', 'Apple', 'Tiny, silent desktop for everyday work and photo editing. Apple M4 10-core CPU, 10-core GPU, 16 GB unified memory, 512 GB SSD.', NULL, 599.00, 10, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 40, TRUE, NOW()),
    ('FT-DESK-019', 'Apple Mac Studio (M4 Max)', 'Apple', 'Compact workstation for video, music and 3D. Apple M4 Max 14-core CPU, 32-core GPU, 36 GB unified memory, 512 GB SSD.', NULL, 1999.00, 5, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 78, TRUE, NOW()),
    ('FT-DESK-020', 'Corsair Vengeance a7400', 'Corsair', 'Enthusiast gaming PC with premium cooling. AMD Ryzen 7 9800X3D, NVIDIA GeForce RTX 5080 16GB, 64 GB RAM, 2 TB SSD.', NULL, 3599.99, 3, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 24, 92, TRUE, NOW()),
    ('FT-DESK-021', 'CyberPowerPC Gamer Xtreme', 'CyberPowerPC', 'Value gaming PC for 1080p. Intel Core i5-14400F, NVIDIA GeForce RTX 5060 8GB, 16 GB RAM, 1 TB SSD.', NULL, 999.99, 9, (SELECT id FROM categories WHERE slug = 'desktops'), 'DESKTOP', 12, 42, TRUE, NOW());

INSERT INTO computer_specs (product_id, cpu_model, gpu_model, ram_gb, storage_gb, screen_size_inches, operating_system) VALUES
    ((SELECT id FROM products WHERE sku = 'FT-DESK-006'), 'Intel Core Ultra 7 265', 'NVIDIA GeForce RTX 5060 Ti 8GB', 32, 1000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-007'), 'Intel Core Ultra 9 285K', 'NVIDIA GeForce RTX 5080 16GB', 32, 2000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-008'), 'AMD Ryzen 7 9700X', 'NVIDIA GeForce RTX 5070 12GB', 32, 1000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-009'), 'Intel Core Ultra 5 225', 'Intel Graphics', 16, 512, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-010'), 'AMD Ryzen 7 9700X', 'NVIDIA GeForce RTX 5070 12GB', 32, 1000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-011'), 'AMD Ryzen 5 8600G', 'Integrated AMD Radeon 760M', 16, 512, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-012'), 'Intel Core Ultra 9 285K', 'NVIDIA GeForce RTX 5080 16GB', 32, 2000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-013'), 'Intel Core i5-14400', 'Intel UHD Graphics 730', 16, 512, NULL, 'Windows 11 Pro'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-014'), 'Intel Core Ultra 7 265F', 'NVIDIA GeForce RTX 5070 Ti 16GB', 32, 2000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-015'), 'AMD Ryzen 5 9600X', 'NVIDIA GeForce RTX 5060 8GB', 16, 1000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-016'), 'Intel Core i7-14700F', 'NVIDIA GeForce RTX 5060 Ti 16GB', 16, 1000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-017'), 'Intel Core i5-14400', 'Intel UHD Graphics 730', 16, 512, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-018'), 'Apple M4 10-core CPU', 'Apple 10-core GPU', 16, 512, NULL, 'macOS'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-019'), 'Apple M4 Max 14-core CPU', 'Apple 32-core GPU', 36, 512, NULL, 'macOS'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-020'), 'AMD Ryzen 7 9800X3D', 'NVIDIA GeForce RTX 5080 16GB', 64, 2000, NULL, 'Windows 11 Home'),
    ((SELECT id FROM products WHERE sku = 'FT-DESK-021'), 'Intel Core i5-14400F', 'NVIDIA GeForce RTX 5060 8GB', 16, 1000, NULL, 'Windows 11 Home');

-- 3. The FutureTech Forge desktops leave "Desktops" (hidden, never deleted)
UPDATE products SET active = FALSE WHERE sku IN ('FT-DESK-001', 'FT-DESK-002', 'FT-DESK-003', 'FT-DESK-004', 'FT-DESK-005');

-- 4. ...and come back as builds the demo customers made with ForgeAI and shared
INSERT INTO saved_builds (user_id, name, source, use_case, budget, created_at, visibility, shared_at) VALUES
    ((SELECT id FROM users WHERE email = 'lina.haddad@example.com'), 'Forge Office', 'AI', 'office', 700.00, NOW(), 'NAMED', NOW()),
    ((SELECT id FROM users WHERE email = 'omar.khalil@example.com'), 'Forge Gamer', 'AI', 'gaming', 1000.00, NOW(), 'ANONYMOUS', NOW()),
    ((SELECT id FROM users WHERE email = 'sara.mansour@example.com'), 'Forge Pro', 'AI', 'gaming', 1300.00, NOW(), 'NAMED', NOW()),
    ((SELECT id FROM users WHERE email = 'omar.khalil@example.com'), 'Forge Elite', 'AI', 'gaming', 2000.00, NOW(), 'NAMED', NOW()),
    ((SELECT id FROM users WHERE email = 'lina.haddad@example.com'), 'Forge Creator', 'AI', 'editing', 2500.00, NOW(), 'ANONYMOUS', NOW());

-- the parts of each build, by SKU (one of each)
INSERT INTO build_items (build_id, product_id, quantity)
SELECT b.id, p.id, 1
FROM (VALUES
    ('Forge Office',  'lina.haddad@example.com',  ARRAY['FT-CPU-030', 'FT-MOTH-006', 'FT-RAM-003', 'FT-STOR-015', 'FT-PSU-007', 'FT-CASE-011', 'FT-COOL-001']),
    ('Forge Gamer',   'omar.khalil@example.com',  ARRAY['FT-CPU-028', 'FT-GPU-012', 'FT-MOTH-006', 'FT-RAM-004', 'FT-STOR-015', 'FT-PSU-007', 'FT-CASE-011', 'FT-COOL-001']),
    ('Forge Pro',     'sara.mansour@example.com', ARRAY['FT-CPU-001', 'FT-GPU-001', 'FT-MOTH-006', 'FT-RAM-004', 'FT-STOR-001', 'FT-PSU-007', 'FT-CASE-011', 'FT-COOL-001']),
    ('Forge Elite',   'omar.khalil@example.com',  ARRAY['FT-CPU-003', 'FT-GPU-004', 'FT-MOTH-006', 'FT-RAM-004', 'FT-STOR-001', 'FT-PSU-007', 'FT-CASE-011', 'FT-COOL-001']),
    ('Forge Creator', 'lina.haddad@example.com',  ARRAY['FT-CPU-012', 'FT-GPU-005', 'FT-MOTH-008', 'FT-RAM-009', 'FT-STOR-009', 'FT-PSU-008', 'FT-CASE-011', 'FT-COOL-001'])
) AS spec(build_name, email, skus)
JOIN users u ON u.email = spec.email
JOIN saved_builds b ON b.user_id = u.id AND b.name = spec.build_name
JOIN products p ON p.sku = ANY (spec.skus);
