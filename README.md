# 星际咖啡 · LBS 附近领券系统

基于地理位置的优惠券发放系统：消费者打开页面即可看到**附近 5 公里内可领取的券**，运营在后台维护券、门店与商品，并配置每张券的**可用门店**与**可用商品**。

> 核心机制：券本身不带坐标。一张券之所以在棠下能看到、在龙洞看不到，是因为它关联的可用门店里，有一家的经纬度落在你周围 5 公里内。匹配路径是 **我的坐标 → 附近门店 → 这些门店关联的券**。

---

## 一、运行方式

> ⚠️ **先分清两个压缩包，这是最容易踩的坑**
>
> | 你下载的文件 | 是什么 | 怎么跑 |
> |---|---|---|
> | `lbs-coupon-win-x64.zip`（**Release 附件**） | 绿色包，含 jar 和 JRE | 解压后**双击 `start.bat`** |
> | `lbs-coupon-main.zip`（仓库首页 Code → Download ZIP） | 源码，没有 jar | 解压后执行 `mvnw.cmd spring-boot:run` |
>
> 源码包里的 `start.bat` 是给绿色包用的，在源码目录里双击它会提示"找不到 app.jar"，这是正常的。

### 方式 A：绿色包（推荐，零安装）

1. 从 [Releases](https://github.com/propono-dispono/lbs-coupon/releases) 下载 `lbs-coupon-win-x64.zip`
2. **完整解压**到任意目录（不要在压缩包预览窗口里直接运行）
3. 双击 **`start.bat`**
4. 等 3~5 秒，浏览器自动打开 `http://127.0.0.1:8080`

不需要装 JDK、不需要装数据库、不需要联网。压缩包里已经带了裁剪过的 JRE（约 45MB）和嵌入式数据库。

关闭服务：关掉那个黑窗口，或按 `Ctrl+C`。

### 方式 B：源码运行（需要 JDK 21）

```bash
./mvnw spring-boot:run          # Windows: mvnw.cmd spring-boot:run
```

Maven Wrapper 会自动下载 Maven，不需要预先安装。首次拉依赖约 2~5 分钟。

### 方式 C：打好的 jar

```bash
java -jar app.jar
```

可选参数：

| 参数 | 说明 |
|---|---|
| `--server.port=9000` | 换端口 |
| `--app.open-browser=false` | 不自动开浏览器（服务器部署用） |
| `--app.admin-token=xxx` | 覆盖管理端令牌 |
| `--spring.profiles.active=mysql` | 切到 MySQL（见第五节） |

---

> 📋 **有专门的验收清单**：`docs/运行与验收指南.md` 里有一份逐项打勾的功能验证表（含每个位置的预期结果、每条 curl 的预期返回），照着走一遍就能把全部功能验完。

## 二、页面入口

| 页面 | 地址 | 说明 |
|---|---|---|
| 消费者端 | http://127.0.0.1:8080/ | 定位 → 附近 5 公里券列表 → 领券 |
| 运营后台 | http://127.0.0.1:8080/admin.html | 券 / 门店 / 商品维护 |

管理端令牌默认 `dev-admin-token-change-me`，页面顶部已预填，点「连接」即可。

---

## 三、演示数据怎么设计的

演示中心是**广州市天河区棠下村**（23.1245, 113.3615），周边 8 家门店是刻意布的局：

| 门店 | 距离中心 | 是否在 5km 内 |
|---|---|---|
| 棠下总店 | 76 米 | 是 |
| 天河公园店 | 979 米 | 是 |
| 员村店 | 1.3 公里 | 是 |
| 岗顶店 | 2.7 公里 | 是 |
| 车陂店 | 3.4 公里 | 是 |
| 珠江新城店 | 4.0 公里 | 是（贴着边界） |
| 龙洞店 | 8.3 公里 | **否** |
| 番禺万博店 | 12.9 公里 | **否** |

9 张券覆盖了全部过滤分支：

| 券 | 用来验证什么 |
|---|---|
| 新人立减 10 元 | `scope=ALL` 全场通用，附近任意门店都能看到 |
| 满 30 减 8 | 绑定 3 家门店，只在这 3 家附近出现 |
| 生椰拿铁 5 折 | `scope=PRODUCT`，除门店外还限定商品 |
| 满 50 减 20 | 绑定岗顶 + 珠江新城（后者 3.99km，边界内侧） |
| 美式咖啡 9.9 元 | 单品券，只绑 1 家店 |
| 双十一满 40 减 15（已结束） | **过期券不展示** |
| 限量 50 张（已抢光） | **库存为 0 不展示** |
| 龙洞店专属 | **门店在 8.3km 外，棠下看不到** |
| 周末限定（未开始） | **开始时间在明天，今天不展示** |

**怎么看效果**：打开消费者端，点右上角位置下拉，从「棠下村」切到「龙洞」，券列表会整个换掉——棠下那一批全部消失，只剩龙洞店专属券和全场通用券。这个切换就是 5 公里过滤在起作用的直接证据。

---

## 四、接口清单

统一响应格式：`{"code":0,"message":"成功","data":...}`，`code != 0` 表示业务失败，HTTP 状态码同步反映（409 库存/限领、401 未授权、400 参数错误）。

### 消费者端

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/coupons/nearby?lat=&lng=&radiusKm=&userId=` | **附近可领券**（按最近门店距离升序） |
| GET | `/api/coupons/{id}?lat=&lng=&userId=` | 券详情（含可用门店、可用商品） |
| GET | `/api/stores/nearby?lat=&lng=&radiusKm=` | 附近门店（含距离） |
| POST | `/api/coupons/{id}/claims` | 领券，body `{"userId":1,"lat":..,"lng":..}` |
| GET | `/api/users/{userId}/coupons` | 我的券 |
| GET | `/api/health` | 健康检查 |

### 管理端（请求头需带 `X-Admin-Token`）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET/POST | `/api/admin/coupons` | 列表 / 新增（含 storeIds、productIds） |
| GET/PUT/DELETE | `/api/admin/coupons/{id}` | 详情 / 编辑 / 删除 |
| PATCH | `/api/admin/coupons/{id}/status?status=0|1` | 上下架 |
| GET/POST | `/api/admin/stores` | 门店列表 / 新增 |
| PUT/DELETE | `/api/admin/stores/{id}` | 编辑 / 删除 |
| GET/POST | `/api/admin/products` | 商品列表 / 新增 |
| PUT/DELETE | `/api/admin/products/{id}` | 编辑 / 删除 |

---

## 五、技术选型与关键设计

| 层 | 选型 | 理由 |
|---|---|---|
| 语言 / 框架 | Java 21 + Spring Boot 3.2.5 | — |
| ORM | MyBatis-Plus 3.5.5 | 单表 CRUD 免写 SQL，复杂查询仍可写注解 |
| 数据库 | **H2 文件模式** | 纯 Java 驱动随 jar 走，面试官零安装；数据落在 `data/lbs.mv.db` |
| 空间检索 | 包围盒预筛 + Haversine 精算 | 详见 `docs/设计方案.md` |
| 前端 | 原生 HTML/CSS/JS，零依赖 | 不引 CDN，内网也不会白屏 |


### 距离筛选的两种实现（默认零依赖，可切 Redis）

| 模式 | 实现 | 依赖 | 适合 |
|---|---|---|---|
| `memory`（默认） | 数据库包围盒预筛 + 应用层 Haversine | 无 | 演示、中小数据量 |
| `redis` | `GEOSEARCH BYRADIUS ... WITHDIST ASC` | 需要 Redis | 门店十万级、高并发 |

切换方式：

```bash
# 默认，不需要 Redis
java -jar app.jar

# 走 Redis GEO（需要本地或远程 Redis）
java -jar app.jar --app.geo.mode=redis --spring.data.redis.host=127.0.0.1
```

**为什么不默认用 Redis**：作业要求「本地可运行」。让面试官为了跑起来先装一个 Redis，
违背了这条底线。所以做成可切换的策略层——默认零依赖，需要时一行参数切到生产解法。

Redis 模式下的关键设计：

| Key | 类型 | 用途 |
|---|---|---|
| `lbs:store:geo` | GEO(ZSET) | 门店坐标索引，member = storeId |
| `lbs:coupon:stock:{id}` | Hash | 券库存，`HINCRBY` 原子扣减 |
| `lbs:user:claimed:{id}` | Set | 已领用户，`SISMEMBER` 判重 |

启动时会自动把数据库里的门店坐标全量同步到 `lbs:store:geo`，
之后每次附近查询就是一条 `GEOSEARCH`，O(log N) 且自带距离排序。

### 为什么用 H2 而不是 MySQL

题目要求「本地可运行」。MySQL 是独立服务，面试官得先装、建库、导数据，这跟「打开就能看」是冲突的。H2 文件模式把数据库变成一个普通文件，跟着项目走。

如果要在真实环境跑，改一个 profile 即可：

```bash
java -jar app.jar --spring.profiles.active=mysql \
  --spring.datasource.url=jdbc:mysql://host:3306/lbs_coupon \
  --spring.datasource.username=lbs --spring.datasource.password=***
```

代码不用改一行，因为数据访问全部收敛在 MyBatis-Plus 的 Mapper 里。

### 为什么不用地图瓦片

地图依赖在线瓦片服务，面试现场如果网络受限，整块区域就是白的。而这张图真正要说明的是「距离关系」而不是「街道长什么样」，所以用自绘 SVG 距离雷达：5 公里同心圆 + 门店点位 + 方位，零依赖、永远画得出来。

---

## 六、目录结构

```
lbs-coupon/
├── pom.xml
├── mvnw / mvnw.cmd               Maven Wrapper（源码方式运行用）
├── start.bat                     绿色包启动脚本
├── src/main/java/com/lbscoupon/
│   ├── common/                   统一响应、错误码、异常、地理算法、券面格式化
│   ├── config/                   配置、鉴权拦截器、自动开浏览器、演示数据初始化
│   ├── domain/                   实体、枚举、Mapper
│   ├── dto/                      请求体与响应体
│   ├── service/                  业务逻辑（LBS 匹配、领券、管理端维护）
│   └── controller/               接口层
├── src/main/resources/
│   ├── application.yml
│   ├── application-mysql.yml     生产 MySQL 配置
│   ├── sql/schema.sql            建表（幂等）
│   ├── sql/data.sql              演示数据
│   └── static/                   前端页面
├── docs/设计方案.md              设计说明（数据模型、算法、并发、取舍）
├── deploy/                       服务器部署材料
└── scripts/build-release.sh      构建绿色包
```

---

## 七、常见问题

**Q：双击 start.bat 窗口一闪就没了**
说明 jar 或 JRE 没找到。请确认是「解压后」再双击，不要在压缩包预览窗口里直接运行。

**Q：8080 端口被占用**
关掉之前启动的窗口，或者用 `java -jar app.jar --server.port=9000` 换端口。

**Q：点了定位，附近一张券都没有**
浏览器定位返回的是 WGS-84 国际坐标，演示门店坐标取自国内地图（GCJ-02），两者在国内差 300~500 米。如果你不在广州，附近自然没有门店——这是正常的。用右上角的位置下拉切到「棠下村」即可看到完整演示。

**Q：想恢复初始演示数据**
删掉项目目录下的 `data` 文件夹，重启服务，会自动重新灌入。

**Q：改了什么会不会影响下次启动**
不会。建表脚本是 `IF NOT EXISTS`，演示数据只在「门店表为空」时才灌。反复启动不会重置你改过的数据。
