-- ================================================================
-- 演示数据：广州市天河区棠下为中心
--
-- 【为什么以棠下为中心】棠下是城中村 + 商圈混合的位置，周边 5 公里内既有员村、
-- 天河公园、岗顶、车陂、珠江新城，也有龙洞（8.3km）和番禺万博（12.9km）这类明显超距的点。
-- 这样一份数据同时能演示「圈内出现」和「圈外不出现」，比全是圈内的数据有说服力。
--
-- 本脚本只在数据库为空时由 DemoDataInitializer 执行一次，所以直接写普通 INSERT，
-- 不需要 IF NOT EXISTS / MERGE 这类幂等处理。
-- ================================================================

-- ---------- 门店（8 家，其中 6 家在 5km 内，2 家在圈外）----------
INSERT INTO store (id, name, brand, address, city, lat, lng, phone, status)
VALUES (1, '棠下总店', '星际咖啡', '广州市天河区棠下村中山大道西 128 号', '广州', 23.1250000, 113.3620000, '020-8888-0001', 1),
       (2, '员村店', '星际咖啡', '广州市天河区员村二横路 36 号', '广州', 23.1168000, 113.3705000, '020-8888-0002', 1),
       (3, '天河公园店', '星际咖啡', '广州市天河区中山大道中 388 号天河公园南门', '广州', 23.1292000, 113.3696000, '020-8888-0003', 1),
       (4, '岗顶店', '星际咖啡', '广州市天河区天河路 598 号岗顶电脑城 1 层', '广州', 23.1352000, 113.3374000, '020-8888-0004', 1),
       (5, '车陂店', '星际咖啡', '广州市天河区车陂路 88 号', '广州', 23.1238000, 113.3952000, '020-8888-0005', 1),
       (6, '珠江新城店', '星际咖啡', '广州市天河区花城大道 85 号高德置地春广场', '广州', 23.1189000, 113.3232000, '020-8888-0006', 1),
       (7, '龙洞店', '星际咖啡', '广州市天河区龙洞迎龙路 168 号', '广州', 23.1902000, 113.4003000, '020-8888-0007', 1),
       (8, '番禺万博店', '星际咖啡', '广州市番禺区汉溪大道东 366 号万博中心', '广州', 23.0085000, 113.3480000, '020-8888-0008', 1);

-- ---------- 商品 ----------
INSERT INTO product (id, name, sku, price_cents, category, status)
VALUES (1, '美式咖啡', 'CF-AMERICANO', 1800, '咖啡', 1),
       (2, '拿铁', 'CF-LATTE', 2600, '咖啡', 1),
       (3, '生椰拿铁', 'CF-COCO-LATTE', 3000, '咖啡', 1),
       (4, '燕麦拿铁', 'CF-OAT-LATTE', 3200, '咖啡', 1),
       (5, '芝士蛋糕', 'DS-CHEESECAKE', 2800, '甜点', 1),
       (6, '可颂', 'BK-CROISSANT', 1600, '烘焙', 1),
       (7, '冷萃咖啡', 'CF-COLD-BREW', 2800, '咖啡', 1),
       (8, '抹茶拿铁', 'CF-MATCHA', 3000, '咖啡', 1);

-- ---------- 优惠券（9 张，覆盖全部过滤分支）----------
-- 1) 全场通用券：scope=ALL，任何有门店的地方都能看到
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (1, '新人立减 10 元', 'CASH', 1000, NULL, 0,
        DATEADD('DAY', -7, CURRENT_TIMESTAMP), DATEADD('DAY', 30, CURRENT_TIMESTAMP),
        500, 12, 1, 'ALL', 1, '新用户专享，全场无门槛，每人限领 1 张');

-- 2) 限门店满减：只有棠下总店、员村店、天河公园店可用
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (2, '满 30 减 8', 'THRESHOLD', 800, NULL, 3000,
        DATEADD('DAY', -3, CURRENT_TIMESTAMP), DATEADD('DAY', 15, CURRENT_TIMESTAMP),
        200, 37, 2, 'STORE', 1, '实付满 30 元可用，限棠下总店、员村店、天河公园店');

-- 3) 限商品折扣：只能用于生椰拿铁，且限车陂店、天河公园店
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (3, '生椰拿铁 5 折', 'DISCOUNT', NULL, 5000, 0,
        DATEADD('DAY', -1, CURRENT_TIMESTAMP), DATEADD('DAY', 7, CURRENT_TIMESTAMP),
        100, 8, 1, 'PRODUCT', 1, '仅限生椰拿铁，限车陂店与天河公园店');

-- 4) 限门店满减：岗顶店、珠江新城店（珠江新城距离中心 3.99km，正好在 5km 边界内侧）
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (4, '满 50 减 20', 'THRESHOLD', 2000, NULL, 5000,
        DATEADD('DAY', -5, CURRENT_TIMESTAMP), DATEADD('DAY', 20, CURRENT_TIMESTAMP),
        150, 21, 1, 'STORE', 1, '实付满 50 元可用，限岗顶店与珠江新城店');

-- 5) 单品特价
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (5, '美式咖啡 9.9 元', 'CASH', 900, NULL, 0,
        DATEADD('DAY', -2, CURRENT_TIMESTAMP), DATEADD('DAY', 10, CURRENT_TIMESTAMP),
        300, 45, 3, 'PRODUCT', 1, '仅限美式咖啡，限天河公园店');

-- 6) 已过期券：end_at 是昨天，任何时间都不该出现
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (6, '双十一满 40 减 15（已结束）', 'THRESHOLD', 1500, NULL, 4000,
        DATEADD('DAY', -30, CURRENT_TIMESTAMP), DATEADD('DAY', -1, CURRENT_TIMESTAMP),
        100, 100, 1, 'STORE', 1, '这张券已经过期，用于验证有效期过滤');

-- 7) 已抢光券：claimed_count = total_stock
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (7, '限量 50 张满 25 减 10（已抢光）', 'THRESHOLD', 1000, NULL, 2500,
        DATEADD('DAY', -2, CURRENT_TIMESTAMP), DATEADD('DAY', 12, CURRENT_TIMESTAMP),
        50, 50, 1, 'STORE', 1, '库存已清零，用于验证库存过滤');

-- 8) 圈外门店专属券：只绑定龙洞店（8.3km），棠下附近不该看到
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (8, '龙洞店专属 满 20 减 5', 'THRESHOLD', 500, NULL, 2000,
        DATEADD('DAY', -1, CURRENT_TIMESTAMP), DATEADD('DAY', 25, CURRENT_TIMESTAMP),
        80, 3, 1, 'STORE', 1, '仅龙洞店可用，距离棠下 8.3km，用于验证超出半径不展示');

-- 9) 未开始券：start_at 是明天
INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents, start_at, end_at,
                    total_stock, claimed_count, per_user_limit, scope, status, description)
VALUES (9, '周末限定 满 60 减 25（未开始）', 'THRESHOLD', 2500, NULL, 6000,
        DATEADD('DAY', 1, CURRENT_TIMESTAMP), DATEADD('DAY', 10, CURRENT_TIMESTAMP),
        200, 0, 1, 'STORE', 1, '明天才生效，用于验证未开始不展示');

-- ---------- 券的可用门店 ----------
INSERT INTO coupon_store (coupon_id, store_id)
VALUES (2, 1), (2, 2), (2, 3),
       (3, 5), (3, 3),
       (4, 4), (4, 6),
       (5, 3),
       (6, 1), (6, 2),
       (7, 2), (7, 3),
       (8, 7),
       (9, 1);

-- ---------- 券的可用商品 ----------
INSERT INTO coupon_product (coupon_id, product_id)
VALUES (3, 3),
       (5, 1);

-- ---------- 演示用户 ----------
INSERT INTO app_user (id, nickname, phone)
VALUES (1, '沈行知', '138-0000-0001'),
       (2, '演示用户', '138-0000-0002');
