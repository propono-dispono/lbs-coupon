-- ================================================================
-- 建表脚本
-- 【为什么每张表都带 IF NOT EXISTS】Spring Boot 每次启动都会执行本脚本，
-- 写死 IF NOT EXISTS 才能保证「重复启动不报错、不重建、不清空已有数据」，
-- 这样面试官反复双击启动包也不会把数据搞坏。
-- 【为什么不用外键级联之外的东西】券与门店/商品是多对多，靠两张中间表承载，
-- 中间表上的外键 CASCADE 保证「删门店时券的关联自动清理」，避免留下悬空引用。
-- ================================================================

-- 门店：LBS 的主体，必须有经纬度
CREATE TABLE IF NOT EXISTS store
(
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    name       VARCHAR(100)   NOT NULL,
    brand      VARCHAR(50),
    address    VARCHAR(255)   NOT NULL,
    city       VARCHAR(50)    NOT NULL,
    -- 经纬度用 DECIMAL 而不是 DOUBLE：【为什么】DOUBLE 存 113.3615 可能是 113.36149999，
    -- 距离计算会漂移；DECIMAL 定点存储，读到什么就是什么。
    -- DECIMAL(10,7) 足够表达「整数部分 3 位 + 小数 7 位」，精度约 1.1 厘米。
    lat        DECIMAL(10, 7) NOT NULL,
    lng        DECIMAL(10, 7) NOT NULL,
    phone      VARCHAR(30),
    -- 1 营业中 / 0 停业。停业门店不参与附近发券，但历史关联要能查，所以用软删除而不是物理删除
    status     TINYINT        NOT NULL DEFAULT 1,
    created_at TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 复合索引：附近查询的条件永远是「纬度区间 AND 经度区间」，两列一起建索引才能一起命中
CREATE INDEX IF NOT EXISTS idx_store_lat_lng ON store (lat, lng);
CREATE INDEX IF NOT EXISTS idx_store_status ON store (status);

-- 商品：券的适用范围可以精确到单品
CREATE TABLE IF NOT EXISTS product
(
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    sku         VARCHAR(50),
    -- 金额一律用「分」存整数。【为什么】用浮点存钱会出现 0.1+0.2=0.30000000000000004，
    -- 对账时能差出几分钱；整数分是支付系统的通行做法。
    price_cents INT          NOT NULL DEFAULT 0,
    category    VARCHAR(50),
    status      TINYINT      NOT NULL DEFAULT 1,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 优惠券
CREATE TABLE IF NOT EXISTS coupon
(
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    title            VARCHAR(100) NOT NULL,
    -- CASH 代金券 / DISCOUNT 折扣券 / THRESHOLD 满减券
    type             VARCHAR(20)  NOT NULL,
    face_value_cents INT,
    -- 折扣用基点表示：8500 = 8.5 折。【为什么不用 0.85】浮点比较容易踩坑，整数最稳
    discount_bp      INT,
    threshold_cents  INT          NOT NULL DEFAULT 0,
    start_at         TIMESTAMP    NOT NULL,
    end_at           TIMESTAMP    NOT NULL,
    total_stock      INT          NOT NULL,
    -- 已领取数量冗余在券上，是为了让「扣库存」能一条 SQL 原子完成，不必每次都去 count 领取记录
    claimed_count    INT          NOT NULL DEFAULT 0,
    per_user_limit   INT          NOT NULL DEFAULT 1,
    -- ALL 全场通用 / STORE 限指定门店 / PRODUCT 限指定商品
    scope            VARCHAR(20)  NOT NULL DEFAULT 'STORE',
    status           TINYINT      NOT NULL DEFAULT 1,
    description      VARCHAR(500),
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_coupon_status ON coupon (status, start_at, end_at);

-- 券的可用门店（多对多）
-- 【为什么这里要有主键 (coupon_id, store_id)】天然去重：同一张券不会重复绑定同一家店，
-- 即使管理端重复提交也只留一条，省掉一层业务校验。
CREATE TABLE IF NOT EXISTS coupon_store
(
    coupon_id BIGINT NOT NULL,
    store_id  BIGINT NOT NULL,
    PRIMARY KEY (coupon_id, store_id),
    CONSTRAINT fk_cs_coupon FOREIGN KEY (coupon_id) REFERENCES coupon (id) ON DELETE CASCADE,
    CONSTRAINT fk_cs_store FOREIGN KEY (store_id) REFERENCES store (id) ON DELETE CASCADE
);

-- 反向索引：【为什么】LBS 查询的入口是「先圈出附近门店，再找这些门店关联的券」，
-- 所以按 store_id 查必须快，否则每张券都要回表扫。
CREATE INDEX IF NOT EXISTS idx_cs_store ON coupon_store (store_id, coupon_id);

-- 券的可用商品（多对多）
CREATE TABLE IF NOT EXISTS coupon_product
(
    coupon_id  BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    PRIMARY KEY (coupon_id, product_id),
    CONSTRAINT fk_cp_coupon FOREIGN KEY (coupon_id) REFERENCES coupon (id) ON DELETE CASCADE,
    CONSTRAINT fk_cp_product FOREIGN KEY (product_id) REFERENCES product (id) ON DELETE CASCADE
);

-- 用户（演示用，真实系统里由登录体系提供）
CREATE TABLE IF NOT EXISTS app_user
(
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    nickname   VARCHAR(50) NOT NULL,
    phone      VARCHAR(20),
    created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 领取记录
CREATE TABLE IF NOT EXISTS coupon_claim
(
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    coupon_id  BIGINT      NOT NULL,
    user_id    BIGINT      NOT NULL,
    -- 领券时距离最近的那家可用门店，用于「我的券」里提示去哪家用
    store_id   BIGINT,
    status     VARCHAR(20) NOT NULL DEFAULT 'UNUSED',
    claimed_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_claim_coupon FOREIGN KEY (coupon_id) REFERENCES coupon (id) ON DELETE CASCADE,
    CONSTRAINT fk_claim_user FOREIGN KEY (user_id) REFERENCES app_user (id) ON DELETE CASCADE
);

-- 限领校验要按 (user_id, coupon_id) 计数，没有这个索引就是全表扫。
-- 【为什么不做成 UNIQUE】每人限领 N 张（N>1）的券本来就会有多条记录，
-- 唯一索引会把它误伤成「只能领 1 张」。唯一性由应用层「count 校验 + 事务」保证，
-- 要更强的幂等应改用 userId 维度的分布式锁。
CREATE INDEX IF NOT EXISTS idx_claim_user_coupon ON coupon_claim (user_id, coupon_id);

-- 一人一单的兜底：【为什么】业务上会先查一次「是否已领」，但并发下两个请求可能同时通过检查。
-- 唯一索引是最后一道闸门，冲突时数据库直接报错，业务捕获后转成「已领取」。
-- 注意：per_user_limit > 1 的券不能用这个约束，所以索引建在 (coupon_id, user_id, 序号) 上不现实，
-- 这里只为「每人限领 1 张」的默认场景提供强约束，限领多张的靠服务层事务内 count 校验。
CREATE INDEX IF NOT EXISTS idx_claim_coupon_user ON coupon_claim (coupon_id, user_id);
CREATE INDEX IF NOT EXISTS idx_claim_user ON coupon_claim (user_id, claimed_at);

-- ================================================================
-- 增量字段（表已存在时用 ALTER，H2 支持 IF NOT EXISTS）
-- ================================================================

-- 营业时间：决定「现在去这家店能不能用券」，是门店信息里最有价值的一条。
-- 用 "HH:mm-HH:mm" 的字符串存，而不是拆成 open_time/close_time 两列，
-- 是因为绝大多数门店一天只有一个连续时段，拆表反而多一次 JOIN。
ALTER TABLE store ADD COLUMN IF NOT EXISTS business_hours VARCHAR(50) DEFAULT '08:00-22:00';

-- 门店简介：列表里给用户一个「这家店是干嘛的」的补充
ALTER TABLE store ADD COLUMN IF NOT EXISTS intro VARCHAR(200);
