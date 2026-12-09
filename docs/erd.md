# FutureTech ERD

Source of truth: the Flyway migrations in `backend/src/main/resources/db/migration/`.
GitHub and VS Code (with a Mermaid extension) render this diagram.

| Migration | What it does |
|---|---|
| V1 | Creates the schema (16 tables) |
| V2 | Loads the catalog (160 products with specs) |
| V3 | PSU size (ATX/SFX) and radiator-fit columns |
| V4 | Saved builds (`saved_builds`, `build_items`) |
| V5 | Demo customers, orders, warranties, points, one saved build |
| V6 | Login security: `users.failed_login_attempts`, `users.locked_until`, `refresh_tokens` |
| V7 | Relabels the cancelled demo order's points reversal as `ORDER_CANCELLED` |
| V8 | Sharing builds (`saved_builds.visibility`, `shared_at`), 16 brand pre-built desktops, the old FutureTech desktops hidden and re-created as shared builds |
| V9 | `password_reset_tokens` |
| V10 | `users.enabled` (staff accounts can be disabled) |
| V11 | New description for the Desktops category |
| V12 | Spending points: `orders.subtotal_amount`, `points_used`, `points_discount`, `delivered_at`; `point_transactions.available_at` |
| V13 | Cost prices for the sales report: `products.cost_price` (admin only), `order_items.unit_cost` (copied at checkout, like `unit_price`); demo values estimated from category margins |

Enum-like columns are `VARCHAR` holding the Java enum name:

- `users.role`: CUSTOMER, STAFF, ADMIN
- `orders.status`: PLACED, SHIPPED, DELIVERED, CANCELLED
- `saved_builds.source`: MANUAL, AI
- `saved_builds.visibility`: PRIVATE, ANONYMOUS, NAMED
- `point_transactions.reason`: EARNED_PURCHASE, ORDER_CANCELLED, ADMIN_ADJUSTMENT, REDEEMED, REDEEM_REFUNDED

Tokens (refresh and password reset) are stored only as SHA-256 hashes, never as the token itself.
Products are never deleted (only hidden with `active = false`), so old orders and builds keep their parts.

```mermaid
erDiagram
    users ||--o{ orders : places
    users ||--o{ point_transactions : earns
    orders |o--o{ point_transactions : "awards"
    orders ||--|{ order_items : contains
    products ||--o{ order_items : "sold as"
    order_items ||--|| warranties : "covered by"
    categories ||--o{ products : groups
    users ||--o{ saved_builds : saves
    saved_builds ||--|{ build_items : contains
    products ||--o{ build_items : "used in"
    users ||--o{ refresh_tokens : "logged in with"
    users ||--o{ password_reset_tokens : "resets with"

    products ||--o| cpu_specs : has
    products ||--o| motherboard_specs : has
    products ||--o| ram_specs : has
    products ||--o| gpu_specs : has
    products ||--o| storage_specs : has
    products ||--o| psu_specs : has
    products ||--o| case_specs : has
    products ||--o| cooler_specs : has
    products ||--o| computer_specs : has
    cooler_specs ||--o{ cooler_supported_sockets : supports

    users {
        bigint id PK
        varchar email UK
        varchar password_hash
        varchar first_name
        varchar last_name
        varchar phone
        varchar role
        int points_balance
        int failed_login_attempts
        timestamp locked_until
        boolean enabled
        timestamp created_at
    }
    refresh_tokens {
        bigint id PK
        bigint user_id FK
        varchar token_hash UK
        timestamp expires_at
        timestamp created_at
        timestamp revoked_at
    }
    password_reset_tokens {
        bigint id PK
        bigint user_id FK
        varchar token_hash UK
        timestamp expires_at
        timestamp created_at
        timestamp used_at
    }
    categories {
        bigint id PK
        varchar name UK
        varchar slug UK
        text description
    }
    products {
        bigint id PK
        varchar sku UK
        varchar name
        varchar brand
        text description
        varchar image_url
        numeric price
        numeric cost_price
        int stock_quantity
        bigint category_id FK
        varchar product_type
        int warranty_months
        int performance_score
        boolean active
        timestamp created_at
    }
    cpu_specs {
        bigint product_id PK,FK
        varchar socket
        int cores
        int threads
        float base_clock_ghz
        float boost_clock_ghz
        int tdp_watts
        boolean integrated_graphics
    }
    motherboard_specs {
        bigint product_id PK,FK
        varchar socket
        varchar chipset
        varchar form_factor
        varchar ram_type
        int ram_slots
        int max_ram_gb
        int m2_slots
    }
    ram_specs {
        bigint product_id PK,FK
        varchar ram_type
        int capacity_gb
        int modules
        int speed_mhz
    }
    gpu_specs {
        bigint product_id PK,FK
        varchar chipset
        int vram_gb
        int length_mm
        int tdp_watts
    }
    storage_specs {
        bigint product_id PK,FK
        varchar storage_type
        int capacity_gb
    }
    psu_specs {
        bigint product_id PK,FK
        int wattage
        varchar efficiency_rating
        boolean modular
        varchar form_factor
    }
    case_specs {
        bigint product_id PK,FK
        varchar max_motherboard_form_factor
        int max_gpu_length_mm
        int max_cooler_height_mm
        varchar max_psu_form_factor
        int max_radiator_mm
    }
    cooler_specs {
        bigint product_id PK,FK
        varchar cooler_type
        int height_mm
        int radiator_mm
    }
    cooler_supported_sockets {
        bigint cooler_id PK,FK
        varchar socket PK
    }
    computer_specs {
        bigint product_id PK,FK
        varchar cpu_model
        varchar gpu_model
        int ram_gb
        int storage_gb
        float screen_size_inches
        varchar operating_system
    }
    orders {
        bigint id PK
        bigint user_id FK
        varchar status
        numeric subtotal_amount
        int points_used
        numeric points_discount
        numeric total_amount
        varchar shipping_full_name
        varchar shipping_address
        varchar shipping_city
        varchar shipping_phone
        timestamp created_at
        timestamp delivered_at
    }
    order_items {
        bigint id PK
        bigint order_id FK
        bigint product_id FK
        int quantity
        numeric unit_price
        numeric unit_cost
    }
    warranties {
        bigint id PK
        bigint order_item_id FK,UK
        date start_date
        date expiry_date
    }
    saved_builds {
        bigint id PK
        bigint user_id FK
        varchar name
        varchar source
        varchar use_case
        numeric budget
        varchar visibility
        timestamp shared_at
        timestamp created_at
    }
    build_items {
        bigint id PK
        bigint build_id FK
        bigint product_id FK
        int quantity
    }
    point_transactions {
        bigint id PK
        bigint user_id FK
        bigint order_id FK
        int points
        varchar reason
        timestamp available_at
        timestamp created_at
    }
```
