# 星际咖啡 · LBS 附近领券系统

基于地理位置的优惠券发放系统。消费者登录后能看到**附近 5 公里内可领取的券**，运营在后台维护券、门店与商品，并为每张券配置**可用门店**与**可用商品**。

> **第一次看这个项目？建议先读 [1-交付说明.md](1-交付说明.md)** —— 那里有 3 步启动、5 分钟验证路径和设计思路，比这份 README 更适合快速上手。

> 核心考点：**「5 公里」不是券的属性，而是「券 → 可用门店 → 门店坐标」这条链路算出来的结果。**

---

## 一、功能清单

### 消费者端

| # | 功能 | 说明 |
|---|---|---|
| 1 | 昵称登录 | 输入昵称即进，首次自动建号；领券记录归属到该用户 |
| 2 | 个人信息 | 昵称、脱敏手机号、会员等级、持券数 |
| 3 | 附近 5KM 券 | 地图（高德）+ 列表双展示：绿点=查询中心、绿圈=5 公里、红点=圈内有券门店 |
| 4 | 地点搜索 | 输入任意地点（高德 POI），地图与券列表随之切换 |
| 5 | 定位 | 浏览器/高德定位，显示来源与精度 |
| 6 | 券详情 | 可用门店（含地址、营业时间、是否营业中、距离）、可用商品、使用规则 |
| 7 | 领券 | 库存原子扣减、每人限领、重复领取拦截 |
| 8 | 我的券 | 列表 + 状态 |

### 管理端（`/admin.html`）

| # | 功能 | 说明 |
|---|---|---|
| 1 | 登录 | admin / 123456 |
| 2 | 总览 | 券数、门店数、商品数、累计领取、库存告警 |
| 3 | 券管理 | 增删改查 + **可用门店多选** + **可用商品多选** + 上下架 |
| 4 | 门店管理 | 增删改查（名称、地址、经纬度、营业时间、电话） |
| 5 | 商品管理 | 增删改查 |
| 6 | 用户管理 | 用户列表、会员等级、持券数 |
| 7 | **持券记录查询** | 按用户/券筛选，显示领取时间、状态、关联门店与商品 |

---

## 二、技术栈

| 层 | 选型 | 说明 |
|---|---|---|
| 后端 | Spring Boot 3.2 + MyBatis-Plus | — |
| 数据库 | **MySQL 8（主）/ H2（默认兜底）** | 默认 H2 文件库，零安装；`--spring.profiles.active=mysql` 切 MySQL |
| 缓存/空间索引 | Redis（可选） | `--app.geo.mode=redis` 启用 `GEOSEARCH`，默认走应用层计算 |
| 前端 | 原生 H5（无构建） | 零 npm 依赖，改完刷新即生效 |
| 地图 | 高德 JS API 2.0 | 加载失败自动降级为自绘雷达图，不会白屏 |
| 打包 | jlink 精简 JRE | 绿色包内置运行时，面试官不用装 JDK |

---

## 三、目录结构

```
lbs-coupon-v2/
├── src/main/java/com/lbscoupon/
│   ├── common/                 统一响应、异常、错误码、地理计算工具
│   ├── config/                 配置类、管理端令牌拦截器、启动后自动开浏览器
│   ├── controller/
│   │   ├── CouponController     消费者端：附近券、券详情、领券、门店搜索
│   │   ├── UserController       登录、个人信息、我的券
│   │   └── admin/               管理端：券/门店/商品/用户/持券记录/总览
│   ├── domain/
│   │   ├── entity/              数据库实体
│   │   ├── enums/               券类型、适用范围
│   │   └── mapper/              MyBatis-Plus Mapper
│   ├── dto/                     request / response
│   ├── geo/                     ⭐ 距离筛选策略：内存实现 + Redis GEOSEARCH 实现
│   └── service/                 业务逻辑
├── src/main/resources/
│   ├── static/                  前端页面（index.html 消费者端 / admin.html 管理端）
│   ├── sql/schema.sql           H2 建表脚本
│   ├── sql/data.sql             H2 演示数据
│   └── sql/mysql/               MySQL 版建表与数据（方言转换后）
├── src/test/java/com/lbscoupon/
│   └── LbsCouponFlowTest.java   ⭐ 五个核心场景的自动化测试
├── scripts/
│   ├── gen-demo-data.py         演示数据生成器（66 门店 / 27 券 / 20 商品）
│   └── build-release.sh         一键打包绿色运行包
└── docs/
    ├── 设计方案.md               数据模型、算法、并发控制的完整说明
    └── 运行与验收指南.md          逐项打勾的验收清单
```

---

## 四、快速开始

### 方式一：绿色包（不用装任何东西）

1. 下载 Release 中的 `lbs-coupon-win-x64.zip`（约 70 MB）
2. 解压到任意目录
3. 双击 `start.bat`

3~5 秒后浏览器自动打开 `http://127.0.0.1:8080`。

> ⚠️ 不要用仓库首页「Code → Download ZIP」，那个是源码，里面没有可执行文件。

### 方式二：源码运行（需 JDK 21）

```bash
git clone <repo>
cd lbs-coupon-v2
./mvnw spring-boot:run          # Windows cmd 用 mvnw.cmd
```

首次会下载依赖（约 120 MB），之后秒启。

### 方式三：切 MySQL

```bash
# 1. 建库
mysql -u root -p -e "CREATE DATABASE lbs_coupon DEFAULT CHARSET utf8mb4"

# 2. 以 mysql profile 启动（会自动建表并灌演示数据）
./mvnw spring-boot:run -Dspring-boot.run.profiles=mysql
# 或：java -jar app.jar --spring.profiles.active=mysql

# 连接信息可用环境变量覆盖：DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD
```

### 方式四：切 Redis GEO（可选）

```bash
./mvnw spring-boot:run -Dspring-boot.run.arguments=--app.geo.mode=redis
```

启动时会把门店坐标全量同步到 `lbs:store:geo`，之后附近查询走 `GEOSEARCH`。

---

## 五、测试方式

### 5.1 自动化测试（推荐）

```bash
./mvnw test
```

`LbsCouponFlowTest` 覆盖题目要求的五个关键场景：

| 场景 | 测试方法 | 断言要点 |
|---|---|---|
| 正常定位 | `shouldReturnCouponsWithin5km` | 棠下为中心查到券，`total > 0` |
| 无匹配门店 | `shouldReturnEmptyWhenNoStoreNearby` | 北京为中心返回 `total = 0`，不报错 |
| 超出 5KM | `shouldExcludeStoreBeyond5km` | 12.9 公里外的番禺万博店不出现在结果里 |
| 重复领券 | `shouldRejectDuplicateClaim` | 第二次领取返回 409 / 40903 |
| 关联变化 | `shouldReflectRelationChange` | 删掉券的门店关联后，该券不再出现在附近列表 |

> 测试用内存库，不会污染本地 `data/` 目录。

### 5.2 手工验收

打开 `http://127.0.0.1:8080`，按下面顺序点：

| # | 操作 | 预期 |
|---|---|---|
| 1 | 输入昵称「沈行知」→ 进入 | 顶部显示用户芯片，地图加载 |
| 2 | 看券列表 | 每张券带「范围 / 剩 N 天 / 营业中」标签、门店名与距离 |
| 3 | 搜索「龙洞店」选中 | 券列表整体更换（龙洞在 8.3 公里外，棠下的券全部消失） |
| 4 | 搜索「北京」 | 地图飞到北京，列表为空并提示「该区域暂无门店」 |
| 5 | 点「我的位置」 | 定位并显示精度；不准时可搜索地点替代 |
| 6 | 点开一张券 | 可用门店含营业时间与营业中状态、可用商品 |
| 7 | 领一张券 | 成功提示，顶部「N 张券」+1 |
| 8 | 同一张券再领 | 被限领拦截（限领 1 张的券） |
| 9 | 进 `/admin.html`，admin / 123456 | 后台五张统计卡片 |
| 10 | 券管理 → 编辑某张券，取消勾选一家门店 → 保存 | 回首页刷新，该券的可用门店数变少 |
| 11 | 用户管理 → 看持券数 | 与刚才领券结果一致 |
| 12 | 持券记录 → 按用户筛选 | 能看到「谁、何时、领了什么券、哪家店、什么状态」 |

---

## 六、核心设计

### 6.1 为什么券不直接存坐标

券是「营销规则」，门店是「物理位置」。一张券可以在多家店用，一家店也能挂多张券，这是多对多。

如果券自带坐标，同一张券在 3 家店就要存 3 条券记录，改一次规则要改 3 处，统计「这张券发了多少」还要去重。

所以：**券 → 可用门店（关联表）→ 门店坐标**。5 公里匹配走这条链路。

### 6.2 两步距离筛选

```
第 1 步：包围盒预筛（走索引）
  以 (lat, lng) 为圆心、5km 为半径，算出外接矩形的经纬度区间，
  用 lat BETWEEN ... AND lng BETWEEN ... 命中复合索引，
  把候选集从全表压到几行。

第 2 步：球面精算（Haversine）
  逐条算真实球面距离，把矩形四角那些「直线超出 5km」的剔掉。
  矩形面积比内切圆大 27%，不筛就会多出几家实际很远的店。
```

只做第 1 步会多算；只做第 2 步会全表扫三角函数。

### 6.3 两种实现，一个接口

`GeoSearchStrategy` 有两个实现：

| 实现 | 做法 | 适用 |
|---|---|---|
| `MemoryGeoSearchStrategy` | 上面的两步法 | 默认，零依赖 |
| `RedisGeoSearchStrategy` | `GEOSEARCH BYRADIUS ... WITHDIST ASC` | 门店十万级、高并发 |

切换：`--app.geo.mode=redis`。

Redis GEO 底层是 GeoHash + 跳表，O(log N)，且 `WITHDIST` 直接带回距离、`ASC` 自带排序。

### 6.4 并发领券

```sql
-- 判断与自增在一条 SQL 内完成，靠行锁防超发
UPDATE coupon SET claimed_count = claimed_count + 1
WHERE id = #{id} AND claimed_count < total_stock
```

影响行数为 0 就说明抢光了或并发被抢先，直接返回库存不足。

再加 `(user_id, coupon_id)` 唯一索引兜底「一人一单」：即使应用层判重失效，数据库也不会写入两条。

### 6.5 坐标系

- 门店坐标：GCJ-02（国内地图通用）
- 浏览器定位：WGS-84，需转 GCJ-02 后再参与计算
- 高德地图：GCJ-02，与门店一致，无需转换

不做转换的话，定位点会偏 300~500 米。

---

## 七、接口一览

### 消费者端

```
POST /api/auth/login                     昵称登录
GET  /api/users/{id}/profile             用户信息
GET  /api/users/{id}/coupons             我的券
GET  /api/coupons/nearby?lat&lng&radiusKm&userId   附近券（核心）
GET  /api/coupons/{id}?lat&lng           券详情
POST /api/coupons/{id}/claims            领券
GET  /api/stores/nearby?lat&lng          附近门店
GET  /api/stores/search?keyword          门店搜索
```

### 管理端（需 `X-Admin-Token`）

```
POST /api/admin/login                    管理员登录
GET  /api/admin/stats                    总览统计
GET  /api/admin/coupons                  券列表      POST/PUT/DELETE 增删改
GET  /api/admin/stores                   门店列表    POST/PUT/DELETE 增删改
GET  /api/admin/products                 商品列表    POST/PUT/DELETE 增删改
GET  /api/admin/users                    用户列表
GET  /api/admin/claims?userId&couponId   持券记录查询
```

---

## 八、配置项

| 配置 | 默认值 | 说明 |
|---|---|---|
| `app.default-radius-km` | 5 | 默认查询半径 |
| `app.max-radius-km` | 20 | 半径上限，防止前端传超大值 |
| `app.admin-token` | dev-admin-token-change-me | 管理端令牌 |
| `app.admin-username` / `app.admin-password` | admin / 123456 | 管理端登录账号 |
| `app.geo.mode` | memory | `memory` / `redis` |
| `spring.profiles.active` | （空） | 留空用 H2；`mysql` 切 MySQL |

---

## 九、已知限制

| 限制 | 说明 |
|---|---|
| 登录无密码 | 昵称免密是为降低演示成本；真实系统需密码/验证码 + JWT 验签 |
| **消费者接口未做身份校验** | `/api/users/{id}/coupons` 改 URL 里的 id 就能看别人的券。根因同上：昵称登录本身不产生可信身份。生产环境应在拦截器里校验 token 与路径 id 一致，或直接从 token 解析 userId 而不从路径取 |
| 每人限领的并发强度 | 靠「事务内 count 校验 + 原子扣库存」，极端并发下同一用户可能多写一条流水。严格幂等应按 userId 加分布式锁，或对限领 1 张的券加唯一索引 |
| 定位精度受环境限制 | 桌面浏览器无 GPS，校园网 WiFi 未被地图厂商收录时会退化到 IP 定位（精度可达公里级），此时建议用搜索框指定地点 |
| 高德 Key 需联网 | Key 失效或断网时地图退化为自绘雷达图，搜索/筛选/列表功能不受影响 |
| 管理端令牌是配置值 | 未做 JWT + 过期，生产应换成标准鉴权 |

---

## 十、演示脚本（面试时照着走）

1. 输昵称登录 → 顶部出现用户信息
2. 首页看到地图 + 绿圈 + 红点 + 券列表
3. 搜索「龙洞店」→ 券全部换掉（8.3 公里外的店，棠下的券消失），说明过滤在服务端
4. 搜索「北京」→ 地图飞过去，列表为空，说明没有硬编码默认数据
5. 点一张券 → 可用门店（含营业时间）、可用商品
6. 领券 → 成功；再领 → 被拦截
7. 进后台 → 改这张券的可用门店 → 回首页刷新 → 券的可用门店数变化
8. 后台「持券记录」→ 看到刚才那次领取的完整链路
