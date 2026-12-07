-- =========================================
-- 1. SELLERS TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS sellers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    seller_code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    contact_email VARCHAR(254) NOT NULL UNIQUE,
    password_hash TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    city VARCHAR(100) NOT NULL DEFAULT 'Unknown',
    pickup_pincode VARCHAR(6) NOT NULL DEFAULT '560001'
);

-- Also update existing databases when this schema is executed
ALTER TABLE sellers
ADD COLUMN IF NOT EXISTS password_hash TEXT;


-- =========================================
-- 2. CARRIERS TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS carriers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    carrier_code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    tracking_url_template VARCHAR(500) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =========================================
-- 3. SELLER-CARRIERS RELATIONSHIP TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS seller_carriers (
    seller_id BIGINT NOT NULL,
    carrier_id BIGINT NOT NULL,
    account_reference VARCHAR(60) NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    account_number VARCHAR(60) NOT NULL,

    PRIMARY KEY (seller_id, carrier_id),

    FOREIGN KEY (seller_id)
        REFERENCES sellers(id)
        ON DELETE CASCADE,

    FOREIGN KEY (carrier_id)
        REFERENCES carriers(id)
        ON DELETE CASCADE
);


-- =========================================
-- 4. INDEXES
-- =========================================

CREATE INDEX IF NOT EXISTS idx_seller_carriers_carrier_id
ON seller_carriers(carrier_id);

CREATE INDEX IF NOT EXISTS idx_seller_carriers_enabled
ON seller_carriers(seller_id, is_enabled);


-- =========================================
-- 5. SAMPLE SELLER INSERTS
-- =========================================

INSERT INTO sellers
    (seller_code, name, contact_email, city, pickup_pincode)
VALUES
    ('SELL-001', 'Acme Audio', 'ops@acme-audio.example', 'Bengaluru', '560001'),
    ('SELL-002', 'Kochi Crafts', 'hello@kochicrafts.example', 'Kochi', '682001')
ON CONFLICT DO NOTHING;


-- =========================================
-- 6. SAMPLE CARRIER INSERTS
-- =========================================

INSERT INTO carriers
    (carrier_code, name, tracking_url_template)
VALUES
    ('MOCK_EXPRESS', 'Mock Express',
     'https://tracking.mock-express.example/{trackingNumber}'),

    ('SWIFT_POST', 'Swift Post',
     'https://tracking.swift-post.example/{trackingNumber}')
ON CONFLICT DO NOTHING;


-- =========================================
-- 7. SAMPLE SELLER-CARRIER RELATIONSHIPS
-- =========================================

INSERT INTO seller_carriers
    (seller_id, carrier_id, account_reference, account_number)
SELECT
    s.id,
    c.id,
    'ACME-MOCK',
    'ACME-MOCK'
FROM sellers s
CROSS JOIN carriers c
WHERE s.seller_code = 'SELL-001'
  AND c.carrier_code = 'MOCK_EXPRESS'
ON CONFLICT DO NOTHING;


-- =========================================
-- 8. JOIN QUERY
-- Display sellers and their assigned carriers
-- =========================================

SELECT
    s.name AS seller,
    c.name AS carrier,
    sc.account_reference,
    sc.account_number,
    sc.is_enabled
FROM seller_carriers sc
JOIN sellers s ON s.id = sc.seller_id
JOIN carriers c ON c.id = sc.carrier_id
ORDER BY s.id, c.id;


-- =========================================
-- 9. GROUP BY QUERY
-- Count carriers assigned to each seller
-- =========================================

SELECT
    s.name AS seller,
    COUNT(sc.carrier_id) AS total_carriers
FROM sellers s
LEFT JOIN seller_carriers sc
    ON s.id = sc.seller_id
GROUP BY s.id, s.name
ORDER BY s.id;