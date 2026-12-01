-- ================================================================
-- MySQL 8 建表脚本
--
-- 与 H2 版（sql/schema.sql）等价，差异只在方言：
--   CLOB -> TEXT、ALTER ... IF NOT EXISTS -> 直接写进建表语句、
--   索引与字符集显式声明。
--
-- 用法：
--   mysql -u root -p -e "CREATE DATABASE lbs_coupon DEFAULT CHARSET utf8mb4"
--   mysql -u root -p lbs_coupon < sql/mysql/schema.sql
--   然后以 profile=mysql 启动服务，演示数据会自动灌入
-- ================================================================

CREATE TABLE IF NOT EXISTS store (
    id             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '门店 id',
    name           VARCHAR(64)  NOT NULL COMMENT '门店名称',
    brand          VARCHAR(64)  DEFAULT NULL COMMENT '品牌',
    address        VARCHAR(255) NOT NULL COMMENT '详细地址',
    city           VARCHAR(32)  DEFAULT NULL COMMENT '城市',
    lat            DECIMAL(10, 7) NOT NULL COMMENT '纬度（GCJ-02）',
    lng            DECIMAL(10, 7) NOT NULL COMMENT '经度（GCJ-02）',
    phone          VARCHAR(32)  DEFAULT NULL COMMENT '联系电话',
    business_hours VARCHAR(50)  DEFAULT '08:00-22:00' COMMENT '营业时间 HH:mm-HH:mm',
    intro          VARCHAR(200) DEFAULT NULL COMMENT '门店简介',
    status         TINYINT      NOT NULL DEFAULT 1 COMMENT '1 营业 0 停业',
    created_at     DATETIME     DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    -- 包围盒预筛的入口：先按 lat 区间过滤，再按 lng 区间过滤
    KEY idx_store_lat_lng (lat, lng),
    KEY idx_store_city (city)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '门店';

CREATE TABLE IF NOT EXISTS product (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    name        VARCHAR(64)  NOT NULL COMMENT '商品名称',
    sku         VARCHAR(64)  DEFAULT NULL COMMENT 'SKU 编码',
    price_cents INT          NOT NULL DEFAULT 0 COMMENT '单价（分）',
    category    VARCHAR(32)  DEFAULT NULL COMMENT '分类',
    status      TINYINT      NOT NULL DEFAULT 1,
    created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_product_name (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '商品';

CREATE TABLE IF NOT EXISTS coupon (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    title            VARCHAR(64)  NOT NULL COMMENT '券标题',
    type             VARCHAR(16)  NOT NULL COMMENT 'CASH / THRESHOLD / DISCOUNT',
    face_value_cents INT          DEFAULT NULL COMMENT '减免金额（分）',
    discount_bp      INT          DEFAULT NULL COMMENT '折扣基点，8500 = 8.5 折',
    threshold_cents  INT          NOT NULL DEFAULT 0 COMMENT '使用门槛（分）',
    start_at         DATETIME     NOT NULL COMMENT '生效时间',
    end_at           DATETIME     NOT NULL COMMENT '失效时间',
    total_stock      INT          NOT NULL COMMENT '总库存',
    claimed_count    INT          NOT NULL DEFAULT 0 COMMENT '已领数量（冗余计数，供原子扣减用）',
    per_user_limit   INT          NOT NULL DEFAULT 1 COMMENT '每人限领',
    scope            VARCHAR(16)  NOT NULL COMMENT 'ALL / STORE / PRODUCT',
    status           TINYINT      NOT NULL DEFAULT 1 COMMENT '1 上架 0 下架',
    description      VARCHAR(255) DEFAULT NULL,
    created_at       DATETIME     DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_coupon_time (start_at, end_at),
    KEY idx_coupon_status (status)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '优惠券';

CREATE TABLE IF NOT EXISTS coupon_store (
    coupon_id BIGINT NOT NULL,
    store_id  BIGINT NOT NULL,
    PRIMARY KEY (coupon_id, store_id),
    -- 反查方向：给定一批门店，找它们身上有哪些券（附近查询的核心路径）
    KEY idx_cs_store_coupon (store_id, coupon_id),
    CONSTRAINT fk_cs_coupon FOREIGN KEY (coupon_id) REFERENCES coupon (id) ON DELETE CASCADE,
    CONSTRAINT fk_cs_store FOREIGN KEY (store_id) REFERENCES store (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '券-门店关联';

CREATE TABLE IF NOT EXISTS coupon_product (
    coupon_id  BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    PRIMARY KEY (coupon_id, product_id),
    KEY idx_cp_product (product_id),
    CONSTRAINT fk_cp_coupon FOREIGN KEY (coupon_id) REFERENCES coupon (id) ON DELETE CASCADE,
    CONSTRAINT fk_cp_product FOREIGN KEY (product_id) REFERENCES product (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '券-商品关联';

CREATE TABLE IF NOT EXISTS app_user (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    nickname   VARCHAR(32)  NOT NULL COMMENT '昵称，也是演示环境的登录标识',
    phone      VARCHAR(32)  DEFAULT NULL,
    created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_user_nickname (nickname)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '用户';

CREATE TABLE IF NOT EXISTS coupon_claim (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    coupon_id  BIGINT      NOT NULL,
    user_id    BIGINT      NOT NULL,
    store_id   BIGINT      DEFAULT NULL COMMENT '领券时最近的一家可用门店',
    status     VARCHAR(16) NOT NULL DEFAULT 'UNUSED' COMMENT 'UNUSED / USED / EXPIRED',
    claimed_at DATETIME    DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    -- 限领校验按 (user_id, coupon_id) 计数，这里建普通索引。
    -- 【为什么不是 UNIQUE】限领 N 张（N>1）的券会有多条记录，唯一索引会误伤。
    KEY idx_claim_user_coupon (user_id, coupon_id),
    KEY idx_claim_coupon (coupon_id),
    KEY idx_claim_user_time (user_id, claimed_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '领取记录';
