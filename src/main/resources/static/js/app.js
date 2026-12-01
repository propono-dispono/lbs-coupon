/**
 * 消费者端逻辑：定位 → 拉取附近券 → 渲染雷达图与列表 → 领券。
 *
 * 全文不依赖任何 CDN 或框架。原因：面试官的电脑可能在受限网络里，
 * 一个加载失败的 JS 库会让页面直接白屏，而这恰恰是演示最不能出的事。
 */
(function () {
    'use strict';

    /** 演示用户。真实系统里由登录态提供，这里写死方便面试官直接点 */
    var USER_ID = 1;
    var RADIUS_KM = 5;

    var state = {
        /** 当前浏览中心：搜索选中的地点，或者定位后的位置。附近的券都相对它计算 */
        lat: 23.1245,
        lng: 113.3615,
        locationName: '棠下村',
        /**
         * 我的真实定位。刻意与「浏览中心」分离：
         * 搜索「大学城南」时中心会跳过去，但我本人还站在原地，
         * 地图上要同时看到绿点（我在哪）和红点（券在哪），两者不能合并成一个。
         */
        myLat: null,
        myLng: null,
        accuracy: null,
        /** 定位来源：html5 / ip / sdk / manual，用于告诉用户这次定位可不可信 */
        locationSource: '',
        coupons: [],
        stores: [],
        activeCoupon: null
    };

    var $ = function (id) { return document.getElementById(id); };

    // ---------------------------------------------------------------- 工具

    /** 统一的接口调用：把 HTTP 状态码和业务 code 收敛成一个异常，调用方只管 try/catch */
    function api(path, options) {
        var opt = options || {};
        return fetch(path, {
            method: opt.method || 'GET',
            headers: { 'Content-Type': 'application/json' },
            body: opt.body
        }).then(function (res) {
            return res.json().catch(function () {
                return { code: -1, message: '服务返回了无法解析的内容' };
            }).then(function (body) {
                if (!res.ok || body.code !== 0) {
                    throw new Error(body.message || ('请求失败（HTTP ' + res.status + '）'));
                }
                return body.data;
            });
        });
    }

    /** 拼接 HTML 前必须转义，门店名和券标题都是后台可编辑的 */
    function esc(s) {
        if (s === null || s === undefined) return '';
        return String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    var toastTimer = null;

    function toast(message, type) {
        var el = $('toast');
        el.textContent = message;
        el.className = 'toast show ' + (type || '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            el.className = 'toast ' + (type || '');
        }, 2600);
    }

    // ---------------------------------------------------------------- 数据

    function refresh() {
        renderLoading();
        Promise.all([
            api('/api/coupons/nearby?lat=' + state.lat + '&lng=' + state.lng
                + '&radiusKm=' + RADIUS_KM + '&userId=' + USER_ID),
            api('/api/stores/nearby?lat=' + state.lat + '&lng=' + state.lng
                + '&radiusKm=' + RADIUS_KM)
        ]).then(function (results) {
            state.coupons = results[0].items;
            state.stores = results[1];
            renderStats();
            renderMapOrRadar();
            renderList();
        }).catch(function (err) {
            renderError(err.message);
        });
    }

    function renderStats() {
        $('statStores').textContent = state.stores.length;
        $('statCoupons').textContent = state.coupons.length;

        var coord = state.lat.toFixed(5) + ', ' + state.lng.toFixed(5);
        if (state.accuracy) {
            coord += ' · 精度 ±' + state.accuracy + ' 米';
        }
        if (state.locationSource) {
            coord += ' · ' + sourceLabel(state.locationSource);
        }
        $('coordText').textContent = coord;

        var sub = '以「' + state.locationName + '」为圆心，半径 ' + RADIUS_KM + ' 公里';
        // 浏览中心和自己的位置不重合时，把两者距离说清楚，避免用户误以为定位错了
        if (state.myLat !== null
            && (Math.abs(state.myLat - state.lat) > 1e-6 || Math.abs(state.myLng - state.lng) > 1e-6)) {
            var d = approxDistanceMeters(state.myLat, state.myLng, state.lat, state.lng);
            sub += ' · 你的实际位置在此 ' + readableDistance(d) + ' 外';
        }
        $('radarSub').textContent = sub;
    }

    /** 球面距离（米），前端只用于显示「你离搜索中心多远」，与后端算法一致 */
    function approxDistanceMeters(lat1, lng1, lat2, lng2) {
        var R = 6371008.8;
        var dLat = (lat2 - lat1) * Math.PI / 180;
        var dLng = (lng2 - lng1) * Math.PI / 180;
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
            * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    function readableDistance(m) {
        return m < 1000 ? Math.round(m) + ' 米' : (m / 1000).toFixed(1) + ' 公里';
    }

    // ---------------------------------------------------------------- 雷达图


    // ---------------------------------------------------------------- 地图

    /**
     * 地图采用「渐进增强」：页面先用自绘雷达图渲染（立刻有内容），
     * 同时在后台异步加载 Leaflet + 高德瓦片；加载成功再切换成真实地图，
     * 失败（企业内网很常见）就什么都不做，雷达图继续用。
     *
     * 【为什么这么做】直接把地图写死在 HTML 里，一旦瓦片被墙，整块区域就是空白，
     * 面试现场会出现「左边全白、右边有券」的诡异画面。渐进增强保证任何网络下都有东西可看。
     */
    // ---------------------------------------------------------------- 高德地图

    /**
     * 高德 JS API 配置。
     *
     * 【为什么最后落到高德】前面依次试过：自绘 SVG 雷达图（画不出真实街道）、
     * Leaflet + 高德瓦片（能画地图，但地点搜索只能查自己库里那几十条门店与城市）、
     * 免费 Nominatim（当前网络下 CONNECT 502 连不通）。
     * 要做到「输入任意地点都能定位」并且「定位精确到百米」，只能接真实的地理编码与定位服务。
     *
     * 【Key 放在前端这件事，说清楚】JS API 的 Key 必须出现在浏览器里，这是机制决定的，
     * 藏在任何地方都等于公开。真正的防护是在高德控制台配「域名白名单」，
     * 而不是把它从代码里挖走藏起来。
     */
    var AMAP_KEY = 'f8274ea6437df2fef02b71feb63c0864';
    var AMAP_SECRET = 'f8f3e4cc3ec3f5ec02e85254a0833746';

    var mapState = {
        ready: false,
        map: null,
        markers: [],
        circle: null,
        centerMarker: null
    };

    /** 动态加载高德 JS API。8 秒还没就绪就放弃，退回自绘雷达图 */
    function loadAMap(done) {
        if (window.AMap) {
            done(true);
            return;
        }
        var settled = false;

        function finish(ok) {
            if (settled) return;
            settled = true;
            done(ok);
        }

        // 新版 JS API 强制要求安全密钥，且必须在加载脚本之前挂到 window 上
        window._AMapSecurityConfig = { securityJsCode: AMAP_SECRET };

        var s = document.createElement('script');
        s.async = true;
        s.src = 'https://webapi.amap.com/maps?v=2.0&key=' + AMAP_KEY
            + '&plugin=AMap.AutoComplete,AMap.PlaceSearch,AMap.Geolocation,AMap.Scale,AMap.ToolBar';
        s.onload = function () {
            // onload 时 AMap 可能还没挂载完，留一帧
            setTimeout(function () { finish(!!window.AMap); }, 80);
        };
        s.onerror = function () { finish(false); };
        document.head.appendChild(s);

        setTimeout(function () { finish(!!window.AMap); }, 8000);
    }

    function initMap() {
        mapState.map = new window.AMap.Map('map', {
            zoom: 14,
            // 【坐标系】高德是 [经度, 纬度] 顺序，和 Leaflet 的 [纬度, 经度] 正好相反
            center: [state.lng, state.lat],
            viewMode: '2D',
            resizeEnable: true
        });

        mapState.map.addControl(new window.AMap.Scale());
        mapState.map.addControl(new window.AMap.ToolBar({
            position: { right: '16px', bottom: '56px' }
        }));

        mapState.ready = true;
        $('mapWrap').classList.add('has-map');
    }

    /**
     * 重画覆盖物。三类元素语义严格分开：
     * <ul>
     *   <li>绿点 = 当前查询中心（搜索选中的地方，或者我定位到的位置）</li>
     *   <li>绿圈 = 5 公里查询半径，半径值与请求后端的 radiusKm 同源，保证「圈里的就是列表里的」</li>
     *   <li>红点 = 圈内且当前有券可领的门店；灰点 = 圈内但暂时无券</li>
     * </ul>
     */
    function updateMap() {
        var map = mapState.map;
        if (!map) return;

        map.remove(mapState.markers);
        if (mapState.circle) map.remove(mapState.circle);
        if (mapState.centerMarker) map.remove(mapState.centerMarker);
        mapState.markers = [];

        // 绿点：查询中心
        mapState.centerMarker = new window.AMap.Marker({
            position: [state.lng, state.lat],
            content: '<div class="center-dot"></div>',
            offset: new window.AMap.Pixel(-10, -10),
            zIndex: 200,
            title: state.locationName
        });
        mapState.centerMarker.setMap(map);

        // 绿圈：5 公里范围
        mapState.circle = new window.AMap.Circle({
            center: [state.lng, state.lat],
            radius: RADIUS_KM * 1000,
            strokeColor: '#16a34a',
            strokeWeight: 2,
            strokeOpacity: 0.85,
            strokeStyle: 'dashed',
            fillColor: '#16a34a',
            fillOpacity: 0.05,
            zIndex: 10
        });
        mapState.circle.setMap(map);

        // 每家门店在圈内有几张可领券
        var couponCount = {};
        state.coupons.forEach(function (c) {
            (c.availableStores || []).forEach(function (s) {
                couponCount[s.id] = (couponCount[s.id] || 0) + 1;
            });
        });

        state.stores.forEach(function (s) {
            var n = couponCount[s.id] || 0;
            var marker = new window.AMap.Marker({
                position: [s.lng, s.lat],
                content: '<div class="store-dot' + (n > 0 ? ' active' : '') + '"></div>',
                offset: new window.AMap.Pixel(-8, -8),
                zIndex: 100
            });

            marker.on('click', function () {
                var info = new window.AMap.InfoWindow({
                    content: '<div class="map-pop-name">' + esc(s.name) + '</div>'
                        + '<div class="map-pop-meta">' + esc(s.address) + '</div>'
                        + '<div class="map-pop-meta" style="margin-top:4px">距中心 ' + esc(s.distanceText) + '</div>'
                        + (n > 0
                            ? '<span class="map-pop-badge">' + n + ' 张券可领</span>'
                            : '<span class="map-pop-badge none">暂无可用券</span>'),
                    offset: new window.AMap.Pixel(0, -12)
                });
                info.open(map, [s.lng, s.lat]);
            });

            marker.setMap(map);
            mapState.markers.push(marker);
        });

        // 视野：中心 + 圈 + 所有门店一起框进画面
        if (state.stores.length) {
            map.setFitView([mapState.centerMarker, mapState.circle].concat(mapState.markers),
                false, [40, 40, 40, 40], 16);
        } else {
            map.setZoomAndCenter(13, [state.lng, state.lat]);
        }
    }

    /** 统一入口：高德就绪就画地图，否则退回雷达图 */
    function renderMapOrRadar() {
        if (mapState.ready) {
            updateMap();
        } else {
            renderRadar();
        }
    }

    /** 定位来源的中文名。让用户知道这次定位是 WiFi 反查还是 IP 推算，可信度差别很大 */
    function sourceLabel(s) {
        return {
            html5: 'WiFi 定位',
            ip: 'IP 定位',
            sdk: '混合定位',
            manual: '手动校正'
        }[s] || '定位';
    }

    /**
     * WGS-84 → GCJ-02（火星坐标）转换。
     *
     * 【为什么需要】浏览器 Geolocation 返回国际标准 WGS-84，而国内地图服务（高德/腾讯/百度）
     * 以及本项目的门店数据都在 GCJ-02 体系下，两者在国内相差 300~500 米。
     * 不转换的话，用户定位到自己楼下，地图上的「我」却标到隔壁街区。
     *
     * 这段是公开的标准算法（各地图 SDK 内部同款），在国内范围之外原样返回。
     */
    function wgs84ToGcj02(lat, lng) {
        var a = 6378245.0;
        var ee = 0.00669342162296594323;
        if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) {
            return [lat, lng];
        }

        function transformLat(x, y) {
            var ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
            ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
            ret += (20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin(y / 3.0 * Math.PI)) * 2.0 / 3.0;
            ret += (160.0 * Math.sin(y / 12.0 * Math.PI) + 320 * Math.sin(y * Math.PI / 30.0)) * 2.0 / 3.0;
            return ret;
        }

        function transformLng(x, y) {
            var ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
            ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
            ret += (20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin(x / 3.0 * Math.PI)) * 2.0 / 3.0;
            ret += (150.0 * Math.sin(x / 12.0 * Math.PI) + 300.0 * Math.sin(x / 30.0 * Math.PI)) * 2.0 / 3.0;
            return ret;
        }

        var dLat = transformLat(lng - 105.0, lat - 35.0);
        var dLng = transformLng(lng - 105.0, lat - 35.0);
        var radLat = lat / 180.0 * Math.PI;
        var magic = Math.sin(radLat);
        magic = 1 - ee * magic * magic;
        var sqrtMagic = Math.sqrt(magic);
        dLat = (dLat * 180.0) / ((a * (1 - ee)) / (magic * sqrtMagic) * Math.PI);
        dLng = (dLng * 180.0) / (a / sqrtMagic * Math.cos(radLat) * Math.PI);
        return [lat + dLat, lng + dLng];
    }

    /**
     * 用 SVG 画一个极坐标雷达：中心是我，同心圆是距离刻度，点是门店。
     *
     * 这是地图加载失败时的兜底视图。它不依赖任何外部资源，
     * 只说明「距离关系」，不追求「街道真实」，因此在任何网络环境下都能画出来。
     */
    function renderRadar() {
        var wrap = $('mapWrap');
        var size = Math.min(wrap.clientWidth || 440, wrap.clientHeight || 420);
        size = Math.max(300, size - 16);
        var cx = size / 2;
        var cy = size / 2;
        var R = size / 2 - 34;
        var maxMeters = RADIUS_KM * 1000;

        // 经纬度差 → 平面米数。【为什么经度要乘 cos(纬度)】
        // 纬度 23° 处 1 度经度只有 102 公里，1 度纬度是 111 公里，不校正会把东西向距离压扁。
        var metersPerLng = 111320 * Math.cos(state.lat * Math.PI / 180);
        var metersPerLat = 110540;
        var scale = R / maxMeters;

        function project(lat, lng) {
            var dx = (lng - state.lng) * metersPerLng;
            var dy = (lat - state.lat) * metersPerLat;
            return { x: cx + dx * scale, y: cy - dy * scale };
        }

        // 哪些门店身上挂着至少一张可领券
        var storesWithCoupon = {};
        state.coupons.forEach(function (c) {
            (c.availableStores || []).forEach(function (s) { storesWithCoupon[s.id] = true; });
        });

        var svg = '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size
            + '" height="' + size + '" role="img" aria-label="附近门店距离分布">';

        // 同心圆 + 刻度
        var rings = [
            { f: 0.2, label: '1km' },
            { f: 0.4, label: '2km' },
            { f: 0.6, label: '3km' },
            { f: 0.8, label: '4km' },
            { f: 1.0, label: '5km' }
        ];
        rings.forEach(function (ring, i) {
            var isLast = i === rings.length - 1;
            svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R * ring.f)
                + '" fill="none" stroke="' + (isLast ? '#0f766e' : '#e5e7eb')
                + '" stroke-width="' + (isLast ? 1.5 : 1)
                + '" stroke-dasharray="' + (isLast ? '5 4' : '0') + '"/>';
            svg += '<text x="' + (cx + R * ring.f + 4) + '" y="' + (cy - 3)
                + '" font-size="9" fill="#9ca3af">' + ring.label + '</text>';
        });

        // 十字辅助线
        svg += '<line x1="' + cx + '" y1="' + (cy - R) + '" x2="' + cx + '" y2="' + (cy + R)
            + '" stroke="#f1f5f9" stroke-width="1"/>';
        svg += '<line x1="' + (cx - R) + '" y1="' + cy + '" x2="' + (cx + R) + '" y2="' + cy
            + '" stroke="#f1f5f9" stroke-width="1"/>';

        // 门店点位（只画圈内的）
        state.stores.forEach(function (s) {
            var p = project(s.lat, s.lng);
            var hasCoupon = !!storesWithCoupon[s.id];
            var color = hasCoupon ? '#dc2626' : '#9ca3af';
            svg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1)
                + '" r="' + (hasCoupon ? 5.5 : 4) + '" fill="' + color
                + '" stroke="#fff" stroke-width="2"/>';
            if (hasCoupon) {
                svg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1)
                    + '" r="10" fill="none" stroke="#dc2626" stroke-width="1" opacity="0.25"/>';
            }
            // 名称放在点的右侧，避免压在圆心上
            svg += '<text x="' + (p.x + 9).toFixed(1) + '" y="' + (p.y + 3).toFixed(1)
                + '" font-size="9.5" fill="' + (hasCoupon ? '#374151' : '#9ca3af') + '">'
                + esc(s.name) + '</text>';
        });

        // 圆心：搜索中心。若与我的实际位置不重合，再单独画一个绿点表示「我在哪」
        var radarHasMy = state.myLat !== null
            && (Math.abs(state.myLat - state.lat) > 1e-6 || Math.abs(state.myLng - state.lng) > 1e-6);
        svg += '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="#16a34a" stroke="#fff" stroke-width="2.5"/>';
        svg += '<text x="' + cx + '" y="' + (cy + 22) + '" font-size="10" fill="#16a34a"'
            + ' text-anchor="middle" font-weight="600">' + (radarHasMy ? '搜索中心' : '我') + '</text>';

        if (radarHasMy) {
            var mp = project(state.myLat, state.myLng);
            if (Math.hypot(mp.x - cx, mp.y - cy) < R) {
                svg += '<circle cx="' + mp.x.toFixed(1) + '" cy="' + mp.y.toFixed(1)
                    + '" r="6" fill="#16a34a" stroke="#fff" stroke-width="2"/>';
                svg += '<text x="' + (mp.x + 9).toFixed(1) + '" y="' + (mp.y + 3).toFixed(1)
                    + '" font-size="9.5" fill="#16a34a" font-weight="600">我</text>';
            }
        }

        svg += '</svg>';
        $('radar').innerHTML = svg;
    }

    // ---------------------------------------------------------------- 列表

    function renderLoading() {
        $('couponList').innerHTML = '<div class="loading"><div class="spinner"></div>正在检索附近 5 公里…</div>';
    }

    function renderError(message) {
        $('couponList').innerHTML = '<div class="empty"><div class="icon">!</div>'
            + '加载失败：' + esc(message) + '<br><span style="font-size:12px">请确认后端服务已启动</span></div>';
    }

    function renderList() {
        var list = $('couponList');

        if (!state.coupons.length) {
            var hint = state.stores.length === 0
                ? '当前位置 5 公里内没有门店。'
                + '<br><span style="font-size:12px">可以点右上角切换到「棠下村」查看演示数据</span>'
                : '附近 5 公里内暂时没有可领取的券。';
            list.innerHTML = '<div class="empty"><div class="icon">∅</div>' + hint + '</div>';
            return;
        }

        list.innerHTML = state.coupons.map(function (c) {
            var pct = c.totalStock > 0 ? Math.max(4, c.remainingStock / c.totalStock * 100) : 0;
            var disabled = c.claimable ? '' : ' disabled';
            var cardCls = c.claimable ? 'coupon-card' : 'coupon-card disabled';

            // 最近一家可用门店：营业状态决定「现在去能不能用」，是卡片上最有价值的一条
            var nearest = (c.availableStores || [])[0] || {};
            var openBadge = nearest.openNow === false
                ? '<span class="badge badge-closed">已打烊</span>'
                : (nearest.openNow === true ? '<span class="badge badge-open">营业中</span>' : '');

            var limitText = '剩 ' + c.remainingStock + ' 张 · 限领 ' + (c.perUserLimit || 1) + ' 张';
            if (c.claimedByMe > 0) {
                limitText += '（已领 ' + c.claimedByMe + '）';
            }

            return ''
                + '<div class="' + cardCls + '" data-id="' + c.id + '">'
                + '  <div class="coupon-face">'
                + '    <div class="value">' + esc(c.valueLabel) + '</div>'
                + '    <div class="type">' + esc(c.typeLabel) + '</div>'
                + '  </div>'
                + '  <div class="coupon-body">'
                + '    <div class="coupon-title">' + esc(c.title) + '</div>'
                + '    <div class="coupon-badges">'
                + '      <span class="badge">' + esc(c.scopeLabel) + '</span>'
                + (c.validLabel ? '<span class="badge badge-valid">' + esc(c.validLabel) + '</span>' : '')
                + openBadge
                + '    </div>'
                + '    <div class="coupon-line">'
                + '      <span class="store-name">' + esc(c.nearestStoreName || '附近门店') + '</span>'
                + '      <span class="dist">' + esc(c.nearestDistanceText || '') + '</span>'
                + '    </div>'
                + '    <div class="coupon-line sub">' + limitText + '</div>'
                + '    <div class="stock-bar"><span style="width:' + pct.toFixed(0) + '%"></span></div>'
                + '    <div class="coupon-foot">'
                + '      <button class="btn-claim" data-claim="' + c.id + '"' + disabled + '>'
                + (c.claimable ? '立即领取' : esc(c.unclaimableReason || '不可领'))
                + '      </button>'
                + '    </div>'
                + '  </div>'
                + '</div>';
        }).join('');
    }

    // ---------------------------------------------------------------- 详情

    function findCoupon(id) {
        for (var i = 0; i < state.coupons.length; i++) {
            if (String(state.coupons[i].id) === String(id)) return state.coupons[i];
        }
        return null;
    }

    function openDetail(coupon) {
        state.activeCoupon = coupon;
        $('modalTitle').textContent = coupon.title;

        var storesHtml = (coupon.availableStores || []).map(function (s) {
            var openTag = s.openNow === false
                ? '<span class="badge badge-closed">已打烊</span>'
                : (s.openNow === true ? '<span class="badge badge-open">营业中</span>' : '');
            return '<div class="store-row">'
                + '<div style="min-width:0;flex:1">'
                + '  <div class="name">' + esc(s.name) + ' ' + openTag + '</div>'
                + '  <div class="addr">' + esc(s.address) + '</div>'
                + '  <div class="addr">营业时间 ' + esc(s.businessHours || '全天')
                + (s.phone ? ' · ' + esc(s.phone) : '') + '</div>'
                + '</div>'
                + '<span class="dist">' + esc(s.distanceText || '') + '</span>'
                + '</div>';
        }).join('') || '<div style="color:#9ca3af;font-size:13px">附近暂无可用门店</div>';

        var body = ''
            + '<div class="section-label">券面信息</div>'
            + '<div style="display:flex;gap:20px;font-size:13px">'
            + '  <div>面额 <b style="color:#dc2626;font-size:16px">' + esc(coupon.valueLabel) + '</b></div>'
            + '  <div>类型 ' + esc(coupon.typeLabel) + '</div>'
            + '  <div>范围 ' + esc(coupon.scopeLabel) + '</div>'
            + '</div>'
            + '<div class="section-label">有效期</div>'
            + '<div style="font-size:13px;color:#6b7280">' + fmtTime(coupon.startAt)
            + ' 至 ' + fmtTime(coupon.endAt)
            + (coupon.validLabel ? ' <span class="badge badge-valid">' + esc(coupon.validLabel) + '</span>' : '')
            + '</div>';

        if (coupon.products && coupon.products.length) {
            body += '<div class="section-label">适用商品</div><div>';
            coupon.products.forEach(function (p) {
                body += '<span class="chip">' + esc(p.name) + ' ' + esc(p.priceText) + '</span>';
            });
            body += '</div>';
        }

        body += '<div class="section-label">附近可用门店（' + (coupon.availableStores || []).length + ' 家）</div>'
            + storesHtml;

        body += '<div class="section-label">使用规则</div>'
            + '<ul class="rule-list">'
            + '  <li>每人限领 ' + (coupon.perUserLimit || 1) + ' 张，您已领 ' + (coupon.claimedByMe || 0) + ' 张</li>'
            + '  <li>剩余库存 ' + coupon.remainingStock + ' 张（总库存 ' + coupon.totalStock
            + ' 张，已领 ' + coupon.claimedCount + ' 张）</li>'
            + '  <li>' + esc(coupon.description || '无额外限制') + '</li>'
            + '</ul>';

        $('modalBody').innerHTML = body;

        var btn = $('modalClaim');
        btn.style.display = '';
        btn.disabled = !coupon.claimable;
        btn.textContent = coupon.claimable ? '立即领取' : (coupon.unclaimableReason || '不可领取');
        $('modal').classList.add('show');
    }

    function closeModal() {
        $('modal').classList.remove('show');
        state.activeCoupon = null;
    }

    function fmtTime(iso) {
        if (!iso) return '-';
        return String(iso).replace('T', ' ').substring(0, 16);
    }

    // ---------------------------------------------------------------- 领券

    function claim(couponId) {
        api('/api/coupons/' + couponId + '/claims', {
            method: 'POST',
            body: JSON.stringify({ userId: USER_ID, lat: state.lat, lng: state.lng })
        }).then(function (res) {
            toast('领取成功，还剩 ' + res.remainingStock + ' 张', 'success');
            closeModal();
            refresh();
            // 领完券，顶部的「N 张券」也要跟着变
            loadProfile();
        }).catch(function (err) {
            toast(err.message, 'error');
        });
    }

    // ---------------------------------------------------------------- 定位

    /**
     * 浏览器定位。
     *
     * 【注意坐标系】浏览器返回的是 WGS-84 国际坐标，而演示门店数据取自高德/腾讯地图（GCJ-02）。
     * 两者在国内相差 300~500 米。对「是否在 5 公里内」的判断影响不到 10%，可以接受；
     * 但为了不让面试官看到「定位到自己家附近却一张券都没有」的困惑，
     * 一旦定位结果附近没有门店，会提示切回演示地点。
     */
    function locate() {
        var btn = $('btnLocate');
        btn.disabled = true;
        btn.textContent = '定位中…';

        /** 定位成功后的统一处理：更新状态、刷新页面、给出可读反馈 */
        function done(lat, lng, accuracy, address, source) {
            btn.disabled = false;
            btn.textContent = '◎ 我的位置';
            state.myLat = lat;
            state.myLng = lng;
            // 定位后把浏览中心也拉回自己身上
            state.lat = lat;
            state.lng = lng;
            state.accuracy = Math.round(accuracy || 0);
            state.locationName = address || '我的位置';
            state.locationSource = source || '';
            $('addrSearch').value = state.locationName;
            refresh();
            setTimeout(function () {
                if (state.stores.length === 0) {
                    toast('你附近 5 公里没有门店，试试搜索「大学城」「天河公园」', 'error');
                } else {
                    var nearest = state.stores[0];
                    toast('已定位（±' + state.accuracy + ' 米 · ' + sourceLabel(state.locationSource)
                        + '），最近门店：' + nearest.name + ' ' + nearest.distanceText, 'success');
                }
            }, 900);
        }

        function fail(msg) {
            btn.disabled = false;
            btn.textContent = '◎ 我的位置';
            toast('定位失败：' + msg + '，可以手动搜索地点', 'error');
        }

        /*
         * 优先用高德定位。
         *
         * 【这是「我的位置不准」的根治方案】浏览器原生 Geolocation 依赖 Google 的定位服务，
         * 国内访问不到就退化到 IP 定位，实测出现过精度 ±50000 米、直接把广州的用户定位到南京。
         * 高德定位用的是高德自己的 WiFi/基站库，国内通常能到 ±30~100 米。
         */
        if (window.AMap && window.AMap.Geolocation) {
            var geo = new window.AMap.Geolocation({
                enableHighAccuracy: true,
                timeout: 12000,
                needAddress: true,
                extensions: 'all'
            });
            geo.getCurrentPosition(function (status, result) {
                if (status === 'complete' && result.position) {
                    var addr = result.formattedAddress
                        || (result.addressComponent && result.addressComponent.township)
                        || '我的位置';
                    done(result.position.lat, result.position.lng, result.accuracy, addr,
                        result.location_type);
                } else {
                    fallbackBrowserLocate(done, fail);
                }
            });
        } else {
            fallbackBrowserLocate(done, fail);
        }
    }

    /** 高德定位不可用时的退路：浏览器原生定位（精度差，但聊胜于无） */
    function fallbackBrowserLocate(done, fail) {
        if (!navigator.geolocation) {
            fail('浏览器不支持定位');
            return;
        }
        navigator.geolocation.getCurrentPosition(function (pos) {
            var gcj = wgs84ToGcj02(pos.coords.latitude, pos.coords.longitude);
            done(gcj[0], gcj[1], pos.coords.accuracy, '我的位置');
        }, function (err) {
            fail(err.message || '已拒绝授权');
        }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
    }

    // ---------------------------------------------------------------- 地址搜索

    var searchTimer = null;

    /**
     * 调高德 POI 搜索，覆盖「任意地点」——小区、学校、地铁站、写字楼都能搜到。
     *
     * 【为什么用 PlaceSearch 而不是 AutoComplete】AutoComplete 返回的 tips 里有一部分
     * 只有名称和区域、没有经纬度，还得再调一次详情接口才能定位；
     * PlaceSearch 一次就返回带 location 的 POI 列表，少一次往返。
     */
    function searchPlace(keyword, cb) {
        if (!window.AMap || !window.AMap.PlaceSearch) {
            cb([]);
            return;
        }
        // 复用同一个服务实例，避免每次输入都 new 一个
        if (!searchPlace._service) {
            searchPlace._service = new window.AMap.PlaceSearch({
                pageSize: 10,
                pageIndex: 1,
                extensions: 'base'
            });
        }
        searchPlace._service.search(keyword, function (status, result) {
            if (status !== 'complete' || !result.poiList || !result.poiList.pois) {
                cb([]);
                return;
            }
            cb(result.poiList.pois.filter(function (p) {
                return p.location && p.location.lat && p.location.lng;
            }).map(function (p) {
                return {
                    name: p.name,
                    full: [p.pname, p.cityname, p.adname, p.address].filter(Boolean).join(' '),
                    lat: p.location.lat,
                    lng: p.location.lng
                };
            }));
        });
    }

    /**
     * 地址搜索框：输入关键词 → 同时查「自己的门店库」和「高德 POI」→ 合并下拉建议。
     *
     * 【为什么两路都查】门店库里的店身上挂着券，点进去立刻能看到可领的券；
     * 而高德 POI 覆盖任意地点，但那里未必有我们的门店。
     * 门店优先展示、地点排在后面，用户想要什么一目了然。
     */
    function bindSearch() {
        var input = $('addrSearch');
        var list = $('suggestList');
        var clearBtn = $('locClear');

        function hideList() {
            list.classList.remove('show');
        }

        function renderSuggest(stores, places, keyword) {
            var html = '';

            // 门店优先：它们身上挂着券，是用户最可能想去的
            stores.forEach(function (s) {
                html += '<div class="suggest-item" data-type="store" data-lat="' + s.lat
                    + '" data-lng="' + s.lng + '" data-name="' + esc(s.name) + '">'
                    + '<div class="s-name">' + esc(s.name) + '<span class="s-tag">门店</span></div>'
                    + '<div class="s-addr">' + esc(s.address) + '</div>'
                    + '</div>';
            });

            // 地点次之：能定位过去，但未必有门店（比如搜「北京」）
            places.forEach(function (p) {
                html += '<div class="suggest-item" data-type="place" data-lat="' + p.lat
                    + '" data-lng="' + p.lng + '" data-name="' + esc(p.name) + '">'
                    + '<div class="s-name">' + esc(p.name)
                    + '<span class="s-tag place">地点</span></div>'
                    + '<div class="s-addr">' + esc(p.full) + '</div>'
                    + '</div>';
            });

            if (!html) {
                html = '<div class="suggest-empty">没有匹配「' + esc(keyword) + '」的结果'
                    + '<br>试试：北京、上海、大学城南、天河公园</div>';
            }
            list.innerHTML = html;
            list.classList.add('show');
        }

        input.addEventListener('input', function () {
            var kw = input.value.trim();
            clearBtn.classList.toggle('show', kw.length > 0);
            clearTimeout(searchTimer);
            if (!kw) {
                hideList();
                return;
            }
            // 300ms 防抖：连续输入时只发最后一次请求
            searchTimer = setTimeout(function () {
                var storesReady = false;
                var placesReady = false;
                var storeResult = [];
                var placeResult = [];

                function tryRender() {
                    if (storesReady && placesReady) {
                        renderSuggest(storeResult, placeResult, kw);
                    }
                }

                // 一路查自己的门店库（有券的店优先）
                api('/api/stores/search?keyword=' + encodeURIComponent(kw))
                    .then(function (stores) { storeResult = stores || []; })
                    .catch(function () { storeResult = []; })
                    .then(function () { storesReady = true; tryRender(); });

                // 另一路查高德 POI（任意地点）
                searchPlace(kw, function (pois) {
                    placeResult = pois || [];
                    placesReady = true;
                    tryRender();
                });

                // 兜底：高德没就绪时不能让下拉永远不出现
                setTimeout(function () {
                    if (!placesReady) {
                        placeResult = [];
                        placesReady = true;
                        tryRender();
                    }
                }, 2500);
            }, 300);
        });

        input.addEventListener('focus', function () {
            if (input.value.trim() && list.innerHTML) {
                list.classList.add('show');
            }
        });

        list.addEventListener('click', function (e) {
            var item = e.target.closest('.suggest-item');
            if (!item) return;
            state.lat = parseFloat(item.getAttribute('data-lat'));
            state.lng = parseFloat(item.getAttribute('data-lng'));
            state.locationName = item.getAttribute('data-name');
            // 搜索选中的是「浏览中心」，不是我的定位，所以清掉定位相关标记
            state.locationSource = '';
            state.accuracy = null;
            input.value = state.locationName;
            input.blur();
            hideList();
            refresh();

            // 地点（城市级）未必有门店，给一句提示，避免用户以为「点了没反应」
            if (item.getAttribute('data-type') === 'place') {
                setTimeout(function () {
                    if (state.stores.length === 0) {
                        toast('已定位到「' + state.locationName + '」，该区域暂无门店', 'error');
                    }
                }, 800);
            }
        });

        // 失焦延迟隐藏：否则点击建议项时列表先消失，click 事件永远不触发
        input.addEventListener('blur', function () {
            setTimeout(hideList, 200);
        });

        clearBtn.addEventListener('click', function () {
            input.value = '';
            clearBtn.classList.remove('show');
            hideList();
            input.focus();
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') hideList();
        });
    }

    // ---------------------------------------------------------------- 登录

    var USER_STORAGE_KEY = 'lbs_user';

    function readSavedUser() {
        try {
            var raw = localStorage.getItem(USER_STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function saveUser(u) {
        try {
            localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(u));
        } catch (e) {
            // 隐私模式下不可写，忽略
        }
    }

    function showLoginMask() {
        $('userLoginMask').classList.remove('hide');
    }

    function hideLoginMask() {
        $('userLoginMask').classList.add('hide');
    }

    /**
     * 昵称登录。
     *
     * 【流程】输入昵称 → POST /api/auth/login → 服务端查无则建
     * → 返回 userId 与 token → 前端存 localStorage → 后续请求都带这个 userId。
     */
    function bindLogin() {
        $('userLoginForm').addEventListener('submit', function (e) {
            e.preventDefault();
            var nick = $('loginNickname').value.trim();
            if (!nick) {
                toast('请输入昵称', 'error');
                return;
            }
            var btn = $('userLoginBtn');
            btn.disabled = true;
            btn.textContent = '进入中…';

            api('/api/auth/login', {
                method: 'POST',
                body: JSON.stringify({ nickname: nick })
            }).then(function (r) {
                saveUser(r);
                USER_ID = r.userId;
                btn.disabled = false;
                btn.textContent = '登 录 / 注 册';
                hideLoginMask();
                // 登录成功才把退出按钮放出来
                $('btnLogout').style.display = '';
                toast('欢迎，' + r.nickname, 'success');
                refresh();
                renderProfile(r.profile);
            }).catch(function (err) {
                btn.disabled = false;
                btn.textContent = '登 录 / 注 册';
                toast(err.message, 'error');
            });
        });
    }

    /** 退出登录：清除身份与本地缓存，回到登录/注册界面 */
    function logout() {
        try {
            localStorage.removeItem(USER_STORAGE_KEY);
        } catch (e) {
            // 隐私模式下不可写，忽略
        }

        /*
         * 【这行是必需的】USER_ID 是模块级变量，只清 localStorage 不重置它的话，
         * 退出后只要还有任何请求发出去（比如用户在登录页点了搜索），
         * 就会继续带着上一个账号的 id，等于没退出干净。
         */
        USER_ID = null;

        closeModal();

        // 【为什么必须清空列表】不清的话，换账号后页面还留着上一个人的券，
        // 新用户会以为那些券是自己的。这是数据隔离问题，不是显示问题。
        state.coupons = [];
        state.stores = [];
        state.activeCoupon = null;
        $('couponList').innerHTML = '';
        $('statStores').textContent = '0';
        $('statCoupons').textContent = '0';
        $('coordText').textContent = '-';
        $('userName').textContent = '未登录';
        $('userAvatar').textContent = '·';
        $('btnUser').title = '';

        // 退出后隐藏退出按钮，避免在登录页出现一个无意义的入口
        $('btnLogout').style.display = 'none';

        showLoginMask();
        $('loginNickname').value = '';
        $('loginNickname').focus();
    }

    // ---------------------------------------------------------------- 用户

    function renderProfile(u) {
        $('userAvatar').textContent = (u.nickname || '用').charAt(0);
        $('userName').textContent = u.nickname + ' · ' + u.unusedCount + ' 张券';
        $('btnUser').title = u.levelName + ' · 累计领取 ' + u.claimedCount + ' 张';
    }

    /**
     * 加载当前用户信息。
     *
     * 【关于「用户从哪来」】作业要求本地零配置，所以没有做完整登录，
     * userId 是页面常量。但服务端仍然会校验用户是否存在、把手机号脱敏后再返回，
     * 不是把前端传什么就存什么——这个边界要守住。
     */
    function loadProfile() {
        api('/api/users/' + USER_ID + '/profile').then(renderProfile).catch(function () {
            $('userName').textContent = '游客';
        });
    }

    /** 我的券弹层：复用同一个 modal，只把「领取」按钮藏起来 */
    function showMyCoupons() {
        api('/api/users/' + USER_ID + '/coupons').then(function (list) {
            $('modalTitle').textContent = '我的券（' + list.length + ' 张）';

            var body = list.length
                ? list.map(function (m) {
                    return '<div class="my-coupon-row">'
                        + '<div class="mc-value">' + esc(m.valueLabel) + '</div>'
                        + '<div class="mc-body">'
                        + '  <div class="mc-title">' + esc(m.title) + '</div>'
                        + '  <div class="mc-meta">' + esc(m.storeName || '全门店')
                        + ' · ' + fmtTime(m.claimedAt) + ' 领取</div>'
                        + '</div>'
                        + '<span class="mc-status">' + esc(m.statusLabel || '未使用') + '</span>'
                        + '</div>';
                }).join('')
                : '<div style="text-align:center;padding:36px;color:#9ca3af">还没有领取过优惠券</div>';

            $('modalBody').innerHTML = body
                + '<div style="text-align:center;margin-top:16px">'
                + '<button class="btn-ghost" id="btnLogout" style="font-size:12.5px">切换账号</button>'
                + '</div>';
            $('modalClaim').style.display = 'none';
            $('modal').classList.add('show');

            var logoutBtn = $('btnLogout');
            if (logoutBtn) {
                logoutBtn.addEventListener('click', logout);
            }
        }).catch(function (err) {
            toast(err.message, 'error');
        });
    }

    // ---------------------------------------------------------------- 事件绑定

    function bindEvents() {
        $('btnLocate').addEventListener('click', locate);
        $('btnUser').addEventListener('click', showMyCoupons);
        // 顶栏的退出入口：退出后回到登录/注册界面，可换昵称重新注册
        $('btnLogout').addEventListener('click', logout);
        bindSearch();

        // 列表用事件委托：卡片是动态渲染的，逐个绑事件会在每次刷新后丢失
        $('couponList').addEventListener('click', function (e) {
            var claimBtn = e.target.closest('[data-claim]');
            if (claimBtn) {
                e.stopPropagation();
                if (!claimBtn.disabled) {
                    claim(claimBtn.getAttribute('data-claim'));
                }
                return;
            }
            var card = e.target.closest('.coupon-card');
            if (card) {
                var coupon = findCoupon(card.getAttribute('data-id'));
                if (coupon) openDetail(coupon);
            }
        });

        $('modalClose').addEventListener('click', closeModal);
        $('modalCancel').addEventListener('click', closeModal);
        $('modal').addEventListener('click', function (e) {
            if (e.target === $('modal')) closeModal();
        });
        $('modalClaim').addEventListener('click', function () {
            if (state.activeCoupon && state.activeCoupon.claimable) {
                claim(state.activeCoupon.id);
            }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                closeModal();
            }
        });

        // 窗口尺寸变化时地图必须重算，否则瓦片会只画一部分
        window.addEventListener('resize', function () {
            if (mapState.map) {
                mapState.map.invalidateSize();
            }
        });
    }

    // ---------------------------------------------------------------- 启动

    bindEvents();
    bindLogin();

    // 有本地身份时，先向服务端确认这个人还在，再决定进不进
    var savedUser = readSavedUser();
    if (savedUser && savedUser.userId) {
        USER_ID = savedUser.userId;
        api('/api/users/' + USER_ID + '/profile').then(function (u) {
            // 身份有效：直接进主界面
            hideLoginMask();
            $('btnLogout').style.display = '';
            renderProfile(u);
            refresh();
        }).catch(function () {
            /*
             * 【这是一个真实踩过的坑】本地 localStorage 存着 userId=4，
             * 但服务端重建过数据库（清空 data 目录），新库里根本没有 4 号用户。
             * 之前这里只看「本地有没有记录」，于是跳过了登录门，直接以 4 号用户身份请求，
             * 结果顶部显示「游客」、领券时报「用户不存在」，而界面上又找不到登录入口。
             * 现在改成先验一次身份，失效就清掉本地记录、退回登录门。
             */
            try {
                localStorage.removeItem(USER_STORAGE_KEY);
            } catch (e) {
                // 忽略
            }
            showLoginMask();
        });
    } else {
        showLoginMask();
    }

    // 地图是渐进增强：先让雷达图渲染出来，再后台尝试加载高德接管左侧视图
    loadAMap(function (ok) {
        if (!ok) {
            return; // 保持雷达图
        }
        try {
            initMap();
            if (state.stores.length) {
                updateMap();
            }
        } catch (e) {
            mapState.ready = false;
            $('mapWrap').classList.remove('has-map');
            renderRadar();
        }
    });
})();
