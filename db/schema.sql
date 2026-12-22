-- ============================================================================
-- VOIDFORM — Cloudflare D1 (SQLite) schema
-- 约定：金额一律以「美分」整数存储（18900 = $189.00），避免浮点误差；
--       时间一律为 Unix 秒（strftime('%s','now')）。
-- 幂等：webhook_events 表记录已处理的 PayPal 事件 ID，防止重复扣库存。
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- products 商品
-- status: active 上架 / draft 草稿 / archived 下架
-- images & variants 存 JSON 文本，兼容 R2 路径或任意外链 URL
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
  id               TEXT PRIMARY KEY,
  slug             TEXT NOT NULL UNIQUE,
  name             TEXT NOT NULL,
  category         TEXT NOT NULL CHECK (category IN ('bags', 'liquid-metal', 'accessories')),
  tagline          TEXT,
  description      TEXT NOT NULL,
  price            INTEGER NOT NULL CHECK (price >= 0),
  compare_at_price INTEGER,
  sku              TEXT NOT NULL UNIQUE,
  stock            INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'archived')),
  images           TEXT NOT NULL DEFAULT '[]',
  variants         TEXT NOT NULL DEFAULT '[]',
  featured         INTEGER NOT NULL DEFAULT 0,
  weight_g         INTEGER,
  dimensions       TEXT,
  material_care    TEXT,
  created_at       INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
  updated_at       INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX IF NOT EXISTS idx_products_featured ON products(featured);

-- ----------------------------------------------------------------------------
-- coupons 优惠券
-- type: percent（value 为 0-100 的整数百分比）/ fixed（value 为美分）
-- max_uses NULL = 无限；expires_at NULL = 永不过期
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS coupons (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  type        TEXT NOT NULL CHECK (type IN ('percent', 'fixed')),
  value       INTEGER NOT NULL CHECK (value >= 0),
  min_order   INTEGER NOT NULL DEFAULT 0,
  max_uses    INTEGER,
  used_count  INTEGER NOT NULL DEFAULT 0,
  expires_at  INTEGER,
  enabled     INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_coupons_enabled ON coupons(enabled);

-- ----------------------------------------------------------------------------
-- posts 博客 / Journal
-- 前台发布条件：status = 'published' AND published_at <= 当前时间戳
-- 后台设定未来 published_at 即定时发布，无需重新构建部署
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS posts (
  id           TEXT PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  excerpt      TEXT NOT NULL DEFAULT '',
  content      TEXT NOT NULL DEFAULT '',
  cover_image  TEXT,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at INTEGER,
  created_at   INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
  updated_at   INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_posts_publish ON posts(status, published_at);

-- ----------------------------------------------------------------------------
-- orders 订单
-- status: pending 待付款 / paid 已付款 / failed 失败
-- 创建 PayPal 订单时落一条 pending；Webhook 验签通过后更新为 paid
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
  id                    TEXT PRIMARY KEY,
  paypal_order_id       TEXT UNIQUE,
  paypal_capture_id     TEXT,
  email                 TEXT NOT NULL DEFAULT '',
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  currency              TEXT NOT NULL DEFAULT 'USD',
  subtotal              INTEGER NOT NULL,
  discount              INTEGER NOT NULL DEFAULT 0,
  shipping              INTEGER NOT NULL DEFAULT 0,
  total                 INTEGER NOT NULL,
  coupon_code           TEXT,
  coupon_id             TEXT,
  shipping_name         TEXT,
  shipping_address      TEXT,
  paypal_transaction_id TEXT,
  created_at            INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
  paid_at               INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_paypal ON orders(paypal_order_id);

-- ----------------------------------------------------------------------------
-- order_items 订单明细（下单时快照，避免后续改价影响历史订单）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_items (
  id         TEXT PRIMARY KEY,
  order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  name       TEXT NOT NULL,
  sku        TEXT,
  variant    TEXT,
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL,
  image      TEXT
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

-- ----------------------------------------------------------------------------
-- webhook_events PayPal 事件幂等账本
-- 处理 PAYMENT.CAPTURE.COMPLETED 前先插入 event_id；唯一约束冲突即视为重复回调
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS webhook_events (
  event_id    TEXT PRIMARY KEY,
  type        TEXT NOT NULL,
  resource_id TEXT,
  created_at  INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
);

-- ============================================================================
-- SEED DATA — 2 条英文测试商品
-- 图片为 Unsplash 占位外链，正式上线前替换为 R2 地址
-- ============================================================================
INSERT INTO products
  (id, slug, name, category, tagline, description, price, compare_at_price, sku, stock, status, images, variants, featured, weight_g, dimensions, material_care)
VALUES
  (
    'prd_obsidian_moto_bag',
    'obsidian-moto-mini-bag',
    'OBSIDIAN MOTO MINI BAG',
    'bags',
    'Hardware as architecture.',
    'A compact moto silhouette cut from vegetable-tanned black leather, loaded with gunmetal rivets and a sculptural zip pull. Lined in charcoal cotton. Built to age, not to fade.',
    18900,
    22900,
    'VF-BAG-001',
    24,
    'active',
    '["https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=1200&q=80","https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=1200&q=80"]',
    '[{"name":"Color","options":["Obsidian Black","Distressed Silver"]}]',
    1,
    780,
    '24 × 16 × 8 cm',
    'Wipe with a dry cloth. Store dust-bagged away from direct light.'
  ),
  (
    'prd_liquid_mercury_cuff',
    'liquid-mercury-cuff',
    'LIQUID MERCURY CUFF',
    'liquid-metal',
    'Molten form, frozen.',
    'A single open cuff cast from polished stainless steel, its surface pulled into soft liquid folds. Weighted, reflective, deliberately irregular. Each piece catches light differently.',
    9800,
    NULL,
    'VF-JWL-002',
    8,
    'active',
    '["https://images.unsplash.com/photo-1611652022419-a9419f74343d?w=1200&q=80","https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?w=1200&q=80"]',
    '[{"name":"Finish","options":["Mirror Chrome","Brushed Gunmetal"]}]',
    1,
    95,
    'One size — 58 mm inner diameter',
    'Polish with a soft microfiber cloth. Avoid contact with perfume and salt water.'
  );

-- 可选：1 张测试优惠券（便于第 3 步验证后端校验逻辑）
INSERT INTO coupons (id, code, type, value, min_order, max_uses, used_count, expires_at, enabled)
VALUES ('cpn_welcome10', 'WELCOME10', 'percent', 10, 0, 100, 0, NULL, 1);

-- 可选：1 篇已发布文章（验证定时发布查询逻辑）
INSERT INTO posts (id, slug, title, excerpt, content, cover_image, status, published_at)
VALUES (
  'pst_001',
  'the-weight-of-hardware',
  'THE WEIGHT OF HARDWARE',
  'On rivets, mass, and why a bag should feel like armour.',
  '## The weight of hardware\n\nWe build with mass on purpose. A bag that moves with you should also hold its ground.\n\nEvery rivet is placed by hand.',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=1200&q=80',
  'published',
  strftime('%s', 'now')
);
