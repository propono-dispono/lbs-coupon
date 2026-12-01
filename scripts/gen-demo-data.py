#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成演示数据 SQL。

【为什么用脚本而不是手写】65 家门店 + 25 张券 + 20 个商品，手写既有几百行，
改一个距离点又要重排所有 id。脚本能保证 id 连续、外键一致，改数据只需改锚点。

【坐标怎么来的】按真实商圈取锚点，再叠加 ±0.004 度（约 400 米）的确定性偏移，
让门店落在商圈周边而不是精确重叠。偏移用固定种子，保证每次生成结果一致。

用法：python scripts/gen-demo-data.py > src/main/resources/sql/data.sql
"""
import random

random.seed(20261201)

# ---------------------------------------------------------------- 城市锚点

GUANGZHOU = {
    "city": "广州",
    "center": (23.1245, 113.3615),   # 棠下村，主演示中心
    "stores": [
        ("棠下总店", 23.1245, 113.3620), ("棠下二店", 23.1270, 113.3580),
        ("员村店", 23.1168, 113.3705), ("员村二店", 23.1130, 113.3670),
        ("天河公园店", 23.1292, 113.3696), ("岗顶店", 23.1352, 113.3374),
        ("车陂店", 23.1238, 113.3952), ("车陂南店", 23.1130, 113.3960),
        ("珠江新城店", 23.1189, 113.3232), ("体育西店", 23.1330, 113.3220),
        ("石牌桥店", 23.1370, 113.3300), ("龙洞店", 23.1902, 113.4003),
        ("番禺万博店", 23.0085, 113.3480), ("华景新城店", 23.1400, 113.3520),
        ("东圃店", 23.1180, 113.4050), ("天河北店", 23.1450, 113.3280),
        ("林和西店", 23.1470, 113.3230), ("广州东站店", 23.1490, 113.3250),
        ("天河客运站店", 23.1650, 113.3450), ("五山店", 23.1520, 113.3480),
        ("岑村店", 23.1600, 113.3780), ("科韵路店", 23.1300, 113.3800),
        ("棠东店", 23.1280, 113.3720), ("骏景花园店", 23.1300, 113.3900),
        ("中海康城店", 23.1280, 113.4000), ("汇彩路店", 23.1150, 113.4000),
        ("黄村店", 23.1280, 113.4100), ("珠村店", 23.1200, 113.4150),
        ("奥体中心店", 23.1400, 113.4050), ("天河智慧城店", 23.1550, 113.4050),
        ("龙口西店", 23.1400, 113.3400), ("天河南店", 23.1320, 113.3260),
        ("太古汇店", 23.1330, 113.3250), ("正佳广场店", 23.1330, 113.3270),
        ("天河城店", 23.1320, 113.3240),
        # 大学城片区：给「真实定位」留一块可用的数据，否则在广工读书时定位过去是空白
        ("广工大学城店", 23.0470, 113.3970), ("大学城北店", 23.0560, 113.3900),
        ("大学城南店", 23.0380, 113.4000), ("贝岗商业街店", 23.0520, 113.3930),
        ("大学城中心湖店", 23.0500, 113.3880), ("新造店", 23.0300, 113.4200),
    ],
}

SHENZHEN_NANSHAN = {
    "city": "深圳",
    "stores": [
        ("科技园店", 22.5400, 113.9340), ("深大店", 22.5330, 113.9330),
        ("海岸城店", 22.5170, 113.9330), ("后海店", 22.5080, 113.9350),
        ("蛇口店", 22.4900, 113.9200), ("南头店", 22.5400, 113.9100),
        ("白石洲店", 22.5350, 113.9750), ("世界之窗店", 22.5400, 113.9700),
        ("华侨城店", 22.5450, 113.9800), ("大冲店", 22.5450, 113.9500),
        ("西丽店", 22.5900, 113.9500), ("桃源村店", 22.5700, 113.9600),
        ("前海店", 22.5300, 113.8900), ("深圳湾店", 22.5100, 113.9450),
        ("高新园店", 22.5450, 113.9400),
    ],
}

SHENZHEN_FUTIAN = {
    "city": "深圳",
    "stores": [
        ("车公庙店", 22.5360, 114.0250), ("福田CBD店", 22.5390, 114.0570),
        ("会展中心店", 22.5350, 114.0430), ("购物公园店", 22.5350, 114.0500),
        ("华强北店", 22.5445, 114.0870), ("岗厦店", 22.5380, 114.0680),
        ("市民中心店", 22.5460, 114.0630), ("香蜜湖店", 22.5420, 114.0200),
        ("梅林店", 22.5700, 114.0500), ("上梅林店", 22.5750, 114.0450),
    ],
}

DISTRICTS = [
    ("天河区", GUANGZHOU),
    ("南山区", SHENZHEN_NANSHAN),
    ("福田区", SHENZHEN_FUTIAN),
]

# ---------------------------------------------------------------- 商品

PRODUCTS = [
    ("美式咖啡", "CF-AMERICANO", 1800, "咖啡", 1),
    ("拿铁", "CF-LATTE", 2600, "咖啡", 1),
    ("生椰拿铁", "CF-COCO-LATTE", 3000, "咖啡", 1),
    ("燕麦拿铁", "CF-OAT-LATTE", 3200, "咖啡", 1),
    ("冷萃咖啡", "CF-COLD-BREW", 2800, "咖啡", 1),
    ("抹茶拿铁", "CF-MATCHA", 3000, "咖啡", 1),
    ("焦糖玛奇朵", "CF-CARAMEL", 3200, "咖啡", 1),
    ("澳白", "CF-FLATWHITE", 3000, "咖啡", 1),
    ("卡布奇诺", "CF-CAPPUCCINO", 2800, "咖啡", 1),
    ("摩卡", "CF-MOCHA", 3200, "咖啡", 1),
    ("芝士蛋糕", "DS-CHEESECAKE", 2800, "甜点", 1),
    ("提拉米苏", "DS-TIRAMISU", 3000, "甜点", 1),
    ("可颂", "BK-CROISSANT", 1600, "烘焙", 1),
    ("丹麦酥", "BK-DANISH", 1800, "烘焙", 1),
    ("贝果", "BK-BAGEL", 1500, "烘焙", 1),
    ("巴斯克蛋糕", "DS-BASQUE", 3200, "甜点", 1),
    ("抹茶千层", "DS-MATCHA-MILLE", 3400, "甜点", 1),
    ("牛角包", "BK-HORNS", 1500, "烘焙", 1),
    ("柠檬气泡水", "DR-LEMON", 1800, "饮品", 1),
    ("冰摇美式", "DR-ICED-AMERICANO", 2000, "饮品", 1),
]

# 券模板：(标题, 类型, face_value_cents, discount_bp, threshold_cents, 有效期偏移, 库存, 已领, 限领, 范围, 说明)
COUPON_TEMPLATES = [
    ("新人立减 10 元", "CASH", 1000, None, 0, (-7, 30), 500, 12, 1, "ALL", "新用户专享，全场无门槛"),
    ("全场满 50 减 12", "THRESHOLD", 1200, None, 5000, (-5, 25), 300, 45, 1, "ALL", "全场通用，实付满 50 元可用"),
    ("会员日 8.8 折", "DISCOUNT", None, 8800, 0, (-2, 14), 400, 88, 2, "ALL", "会员日限定，全场通用"),
    ("早餐时段满 20 减 5", "THRESHOLD", 500, None, 2000, (-10, 20), 260, 130, 3, "ALL", "每日 7:00-10:00 可用"),
    ("下午茶 9 折", "DISCOUNT", None, 9000, 0, (-3, 40), 500, 210, 2, "ALL", "全门店下午茶时段通用"),

    ("满 30 减 8", "THRESHOLD", 800, None, 3000, (-3, 15), 200, 37, 2, "STORE", "限棠下片区门店"),
    ("满 50 减 20", "THRESHOLD", 2000, None, 5000, (-5, 20), 150, 21, 1, "STORE", "限核心商圈门店"),
    ("生椰拿铁 5 折", "DISCOUNT", None, 5000, 0, (-1, 7), 100, 8, 1, "PRODUCT", "限指定商品"),
    ("美式咖啡 9.9 元", "CASH", 900, None, 0, (-2, 10), 300, 45, 3, "PRODUCT", "限指定商品"),
    ("拿铁第二杯半价", "CASH", 1300, None, 0, (-4, 18), 220, 66, 1, "PRODUCT", "限指定商品"),

    ("棠下片区满 25 减 6", "THRESHOLD", 600, None, 2500, (-2, 12), 180, 30, 2, "STORE", "限棠下片区"),
    ("员村片区 7.5 折", "DISCOUNT", None, 7500, 0, (-1, 9), 120, 14, 1, "STORE", "限员村周边"),
    ("天河公园店专享 满 40 减 10", "THRESHOLD", 1000, None, 4000, (-6, 22), 160, 52, 1, "STORE", "单店专享"),
    ("岗顶商圈满 35 减 9", "THRESHOLD", 900, None, 3500, (-3, 16), 140, 28, 2, "STORE", "限岗顶商圈"),
    ("车陂片区 8 折", "DISCOUNT", None, 8000, 0, (-2, 11), 130, 19, 1, "STORE", "限车陂片区"),
    ("珠江新城写字楼满 60 减 18", "THRESHOLD", 1800, None, 6000, (-8, 30), 200, 77, 1, "STORE", "限珠江新城商圈"),
    ("龙洞店专属 满 20 减 5", "THRESHOLD", 500, None, 2000, (-1, 25), 80, 3, 1, "STORE", "仅龙洞店，距中心 8.3 公里"),
    ("番禺万博专属 满 30 减 8", "THRESHOLD", 800, None, 3000, (-1, 25), 90, 6, 1, "STORE", "仅番禺万博店，距中心 12.9 公里"),
    ("五山片区满 28 减 7", "THRESHOLD", 700, None, 2800, (-4, 19), 150, 33, 2, "STORE", "限五山片区"),
    ("天河北满 45 减 11", "THRESHOLD", 1100, None, 4500, (-7, 26), 170, 58, 1, "STORE", "限天河北商圈"),

    ("深圳南山满 40 减 10", "THRESHOLD", 1000, None, 4000, (-3, 20), 220, 40, 1, "STORE", "限南山片区"),
    ("科技园午市 8.5 折", "DISCOUNT", None, 8500, 0, (-2, 15), 180, 25, 2, "STORE", "限科技园周边"),
    ("福田中心区满 50 减 15", "THRESHOLD", 1500, None, 5000, (-5, 24), 200, 63, 1, "STORE", "限福田中心区"),
    ("华强北专享 9 折", "DISCOUNT", None, 9000, 0, (-1, 13), 160, 22, 1, "STORE", "限华强北商圈"),

    ("双十一满 40 减 15（已结束）", "THRESHOLD", 1500, None, 4000, (-30, -1), 100, 100, 1, "STORE", "已过期，验证有效期过滤"),
    ("限量 50 张满 25 减 10（已抢光）", "THRESHOLD", 1000, None, 2500, (-2, 12), 50, 50, 1, "STORE", "库存清零，验证库存过滤"),
    ("周末限定满 60 减 25（未开始）", "THRESHOLD", 2500, None, 6000, (1, 10), 200, 0, 1, "STORE", "明天生效，验证未开始过滤"),
]

# 各券绑定门店时用的关键城市索引（0=广州, 1=南山, 2=福田）
COUPON_CITY_HINT = {
    "棠下片区满 25 减 6": 0, "员村片区 7.5 折": 0, "天河公园店专享 满 40 减 10": 0,
    "岗顶商圈满 35 减 9": 0, "车陂片区 8 折": 0, "珠江新城写字楼满 60 减 18": 0,
    "龙洞店专属 满 20 减 5": 0, "番禺万博专属 满 30 减 8": 0,
    "五山片区满 28 减 7": 0, "天河北满 45 减 11": 0,
    "深圳南山满 40 减 10": 1, "科技园午市 8.5 折": 1,
    "福田中心区满 50 减 15": 2, "华强北专享 9 折": 2,
    "满 30 减 8": 0, "满 50 减 20": 0,
    "双十一满 40 减 15（已结束）": 0, "限量 50 张满 25 减 10（已抢光）": 0,
    "周末限定满 60 减 25（未开始）": 0,
}


def jitter(lat, lng):
    """在锚点周围 ±0.004 度（约 400 米）内确定性偏移，避免所有门店精确重叠"""
    return (round(lat + random.uniform(-0.004, 0.004), 7),
            round(lng + random.uniform(-0.004, 0.004), 7))


def main():
    out = []
    w = out.append

    w("-- ================================================================")
    w("-- 演示数据（由 scripts/gen-demo-data.py 生成，勿手工修改）")
    w("--")
    w("-- 中心点：广州市天河区棠下村 (23.1245, 113.3615)")
    w("-- 覆盖 2 个城市 3 个片区共 60 家门店，让「真实定位」在不同城市都能有数据可看。")
    w("-- 券共 27 张，其中 3 张用于验证过滤逻辑（已过期 / 已抢光 / 未开始）。")
    w("-- ================================================================")
    w("")

    # ---------- 门店 ----------
    w("-- ---------- 门店 ----------")
    store_id = 0
    store_meta = []   # (id, city_index, name)
    rows = []
    # 营业时段按门店位置分配：写字楼店早开早关，社区店开得久，商场店开得晚
    HOURS = ["07:00-21:00", "08:00-22:00", "07:30-22:30", "09:00-21:00", "08:00-23:00"]
    INTROS = [
        "精品咖啡与轻食，主打手冲与冷萃",
        "社区店，提供堂食与外带，支持自提",
        "写字楼店，早高峰出杯快",
        "商场店，配甜点与烘焙",
        "主打生椰系列与季节限定",
    ]
    for city_idx, (district, data) in enumerate(DISTRICTS):
        for name, lat, lng in data["stores"]:
            store_id += 1
            jlat, jlng = jitter(lat, lng)
            # 大学城那几家实际在番禺区，不能跟着天河区的默认值走，否则地址一眼假
            district_name = district
            if any(k in name for k in ("大学城", "贝岗", "新造")):
                district_name = "番禺区"
            addr = "广东省%s市%s%s" % (data["city"], district_name, name)
            phone = "0%s-8888-%04d" % ("20" if data["city"] == "广州" else "755", store_id)
            hours = random.choice(HOURS)
            intro = random.choice(INTROS)
            rows.append("(%d, '%s', '星际咖啡', '%s', '%s', %.7f, %.7f, '%s', '%s', '%s', 1)"
                        % (store_id, name, addr, data["city"], jlat, jlng, phone, hours, intro))
            store_meta.append((store_id, city_idx, name))
    w("INSERT INTO store (id, name, brand, address, city, lat, lng, phone, business_hours, intro, status) VALUES")
    w(",\n".join("    " + r for r in rows) + ";")
    w("")

    # ---------- 商品 ----------
    w("-- ---------- 商品 ----------")
    prod_rows = []
    for i, (n, sku, price, cat, st) in enumerate(PRODUCTS, start=1):
        prod_rows.append("(%d, '%s', '%s', %d, '%s', %d)" % (i, n, sku, price, cat, st))
    w("INSERT INTO product (id, name, sku, price_cents, category, status) VALUES")
    w(",\n".join("    " + r for r in prod_rows) + ";")
    w("")

    # ---------- 券 ----------
    w("-- ---------- 优惠券 ----------")
    c_rows = []
    c_store_rows = []
    c_prod_rows = []
    by_city = {0: [], 1: [], 2: []}
    for sid, cidx, nm in store_meta:
        by_city[cidx].append(sid)

    for i, tpl in enumerate(COUPON_TEMPLATES, start=1):
        (title, ctype, face, bp, thr, (ds, de), stock, claimed, limit, scope, desc) = tpl
        face_sql = "NULL" if face is None else str(face)
        bp_sql = "NULL" if bp is None else str(bp)
        c_rows.append(
            "(%d, '%s', '%s', %s, %s, %d, DATEADD('DAY', %d, CURRENT_TIMESTAMP), DATEADD('DAY', %d, CURRENT_TIMESTAMP), %d, %d, %d, '%s', 1, '%s')"
            % (i, title, ctype, face_sql, bp_sql, thr, ds, de, stock, claimed, limit, scope, desc)
        )

        # 绑定门店
        if scope == "STORE":
            city_idx = COUPON_CITY_HINT.get(title, 0)
            pool = by_city[city_idx]
            n_bind = min(len(pool), random.randint(1, 5))
            picked = random.sample(pool, n_bind)
            for sid in picked:
                c_store_rows.append("(%d, %d)" % (i, sid))
        elif scope == "PRODUCT":
            city_idx = COUPON_CITY_HINT.get(title, 0)
            pool = by_city[city_idx]
            n_bind = min(len(pool), random.randint(1, 3))
            for sid in random.sample(pool, n_bind):
                c_store_rows.append("(%d, %d)" % (i, sid))
            # 限商品券再绑 1~2 个商品
            for pid in random.sample(range(1, len(PRODUCTS) + 1), random.randint(1, 2)):
                c_prod_rows.append("(%d, %d)" % (i, pid))

    w("INSERT INTO coupon (id, title, type, face_value_cents, discount_bp, threshold_cents,")
    w("                    start_at, end_at, total_stock, claimed_count, per_user_limit,")
    w("                    scope, status, description) VALUES")
    w(",\n".join("    " + r for r in c_rows) + ";")
    w("")

    w("-- ---------- 券的可用门店 ----------")
    for chunk_start in range(0, len(c_store_rows), 8):
        chunk = c_store_rows[chunk_start:chunk_start + 8]
        w("INSERT INTO coupon_store (coupon_id, store_id) VALUES")
        w(",\n".join("    " + r for r in chunk) + ";")

    w("")
    w("-- ---------- 券的可用商品 ----------")
    if c_prod_rows:
        w("INSERT INTO coupon_product (coupon_id, product_id) VALUES")
        w(",\n".join("    " + r for r in c_prod_rows) + ";")

    w("")
    w("-- ---------- 演示用户 ----------")
    w("INSERT INTO app_user (id, nickname, phone) VALUES")
    w("    (1, '沈行知', '138-0000-0001'),")
    w("    (2, '演示用户', '138-0000-0002');")

    print("\n".join(out))


if __name__ == "__main__":
    main()
