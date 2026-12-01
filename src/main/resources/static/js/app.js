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
    // ---------------------------------------------------------------- 百度地图

    /**
     * 百度地图 JS API 配置。
     *
     * 【为什么从高德换到百度】高德的 WiFi 热点库在这个网络环境下，把「广工大学城西生活区」
     * 匹配到了 3 公里外的「新造镇金装里科技公司」；而同一网络下百度定位是正确的。
     * 既然实测百度更准，就换过来。
     *
     * 【坐标系必须处理，这是最容易翻车的地方】
     * 百度用 BD-09，它是 GCJ-02 再偏移一次的产物：
     * <ul>
     *   <li>门店坐标存的是 GCJ-02（国内地图拾取的通用格式），画到百度地图前要转成 BD-09；</li>
     *   <li>百度定位返回的是 BD-09，发给后端算距离前要转回 GCJ-02。</li>
     * </ul>
     * 少了任何一步，所有点位都会整体偏移 500 米左右，而且很难察觉。
     */
    var BAIDU_AK = 'Rx5edSNu3y9Oe72PTxYFdsM3zjptNhOb';

    var mapState = {
        ready: false,
        map: null,
        markers: [],
        circle: null,
        centerMarker: null,
        mapClickHandler: null
    };

    /** GCJ-02 → BD-09。门店坐标存的是 GCJ-02，画到百度地图上前必须转 */
    function gcj02ToBd09(lat, lng) {
        var xPi = Math.PI * 3000.0 / 180.0;
        var z = Math.sqrt(lng * lng + lat * lat) + 0.00002 * Math.sin(lat * xPi);
        var theta = Math.atan2(lat, lng) + 0.000003 * Math.cos(lng * xPi);
        return [z * Math.sin(theta) + 0.006, z * Math.cos(theta) + 0.006];
    }

    /** BD-09 → GCJ-02。百度定位结果要交给后端算距离，必须先转回来 */
    function bd09ToGcj02(lat, lng) {
        var xPi = Math.PI * 3000.0 / 180.0;
        var x = lng - 0.0065;
        var y = lat - 0.006;
        var z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * xPi);
        var theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * xPi);
        return [z * Math.sin(theta), z * Math.cos(theta)];
    }

    /**
     * 等待百度地图就绪。
     *
     * 【为什么这里不动态插入 script】百度 API 的入口脚本内部用 document.write 插入真实脚本，
     * 而 document.write 在 DOM 加载完成后调用会清空整个文档——所以百度必须在 index.html 里
     * 用静态 <script> 引入（见 index.html 末尾）。这里只负责等它挂载好，并设一个上限。
     */
    function loadBMap(done) {
        if (window.BMap) {
            done(true);
            return;
        }
        var tries = 0;
        var timer = setInterval(function () {
            if (window.BMap) {
                clearInterval(timer);
                done(true);
            } else if (++tries > 25) {
                clearInterval(timer);
                done(false);
            }
        }, 100);
    }

    function initMap() {
        mapState.map = new window.BMap.Map('map');
        var start = gcj02ToBd09(state.lat, state.lng);
        mapState.map.centerAndZoom(new window.BMap.Point(start[1], start[0]), 14);
        mapState.map.enableScrollWheelZoom(true);
        mapState.map.addControl(new window.BMap.NavigationControl());
        mapState.map.addControl(new window.BMap.ScaleControl());

        // 校正模式：点了「标记我的真实位置」之后，地图点哪算哪
        mapState.mapClickHandler = function (e) {
            if (!calibrateMode) return;
            var gcj = bd09ToGcj02(e.point.lat, e.point.lng);
            exitCalibrate();
            applyManualLocation(gcj[0], gcj[1]);
        };
        mapState.map.addEventListener('click', mapState.mapClickHandler);

        mapState.ready = true;
        $('mapWrap').classList.add('has-map');
    }

    /**
     * 用 Label 承载 HTML 画圆点。
     *
     * 【为什么不用 BMap.Icon】Icon 需要一个图片 URL（本地文件或网络图），
     * 而绿色/红色圆点用 CSS 画最省事、也最清晰。Label 支持 HTML 内容且能自定义样式，
     * 把它的默认边框和背景清掉就是一个纯圆点。
     */
    function makeDot(className, point) {
        var label = new window.BMap.Label('<div class="' + className + '"></div>', {
            position: point,
            offset: new window.BMap.Size(-10, -10)
        });
        label.setStyle({
            border: 'none',
            backgroundColor: 'transparent',
            padding: '0',
            lineHeight: '0'
        });
        return label;
    }

    /**
     * 重画覆盖物。三类元素语义严格分开：
     * 绿点 = 查询中心；绿圈 = 5 公里（半径与后端 radiusKm 同源）；红点 = 圈内有券门店。
     */
    function updateMap() {
        var map = mapState.map;
        if (!map) return;

        map.clearOverlays();
        mapState.markers = [];

        var bdCenter = gcj02ToBd09(state.lat, state.lng);
        var center = new window.BMap.Point(bdCenter[1], bdCenter[0]);

        // 绿点：查询中心
        mapState.centerMarker = makeDot('center-dot', center);
        map.addOverlay(mapState.centerMarker);

        // 绿圈：5 公里范围
        mapState.circle = new window.BMap.Circle(center, RADIUS_KM * 1000, {
            strokeColor: '#16a34a',
            strokeWeight: 2,
            strokeOpacity: 0.85,
            strokeStyle: 'dashed',
            fillColor: '#16a34a',
            fillOpacity: 0.05
        });
        map.addOverlay(mapState.circle);

        var couponCount = {};
        state.coupons.forEach(function (c) {
            (c.availableStores || []).forEach(function (s) {
                couponCount[s.id] = (couponCount[s.id] || 0) + 1;
            });
        });

        var viewPoints = [center];

        state.stores.forEach(function (s) {
            var bd = gcj02ToBd09(s.lat, s.lng);
            var pt = new window.BMap.Point(bd[1], bd[0]);
            viewPoints.push(pt);

            var n = couponCount[s.id] || 0;
            var label = makeDot('store-dot' + (n > 0 ? ' active' : ''), pt);

            label.addEventListener('click', function () {
                var html = '<div class="map-pop-name">' + esc(s.name) + '</div>'
                    + '<div class="map-pop-meta">' + esc(s.address) + '</div>'
                    + '<div class="map-pop-meta" style="margin-top:4px">距中心 ' + esc(s.distanceText) + '</div>'
                    + (n > 0
                        ? '<span class="map-pop-badge">' + n + ' 张券可领</span>'
                        : '<span class="map-pop-badge none">暂无可用券</span>');
                var info = new window.BMap.InfoWindow(html, {
                    width: 230,
                    offset: new window.BMap.Size(0, -16)
                });
                map.openInfoWindow(info, pt);
            });

            map.addOverlay(label);
            mapState.markers.push(label);
        });

        // 视野：中心 + 所有门店一起框进画面
        if (viewPoints.length > 1) {
            map.setViewport(viewPoints, { margins: [40, 40, 40, 40] });
        } else {
            map.centerAndZoom(center, 13);
        }
    }

    /** 统一入口：百度就绪就画地图，否则退回雷达图 */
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

    var calibrateMode = false;

    /**
     * 精度差时把校正入口亮出来。
     *
     * 【为什么要有这个】高德的 WiFi 热点库在校园、宿舍这类区域常常命中错误的 AP，
     * 实测把「广工大学城西生活区」定位到了 3 公里外的「新造镇某科技公司」。
     * 这是外部数据缺失，前端算法解决不了；但可以像美团、滴滴那样，
     * 让用户自己在地图上点一下真实位置，把控制权交回去。
     */
    function showCalibrateHint(accuracy, address) {
        var el = $('calibrateHint');
        if (!el) return;
        el.innerHTML = '定位精度 ±' + accuracy + ' 米'
            + (address ? '（' + esc(address) + '）' : '')
            + '，位置可能不准。'
            + '<button id="btnCalibrate">在地图上标记我的真实位置</button>';
        el.classList.add('show');
        var btn = $('btnCalibrate');
        if (btn) {
            btn.addEventListener('click', enterCalibrate);
        }
    }

    function enterCalibrate() {
        if (!mapState.ready || !mapState.map) {
            toast('地图还没加载完成，稍后再试', 'error');
            return;
        }
        calibrateMode = true;
        $('mapWrap').classList.add('calibrating');
        var el = $('calibrateHint');
        el.innerHTML = '请在地图上点击你的真实位置（按 Esc 取消）';
        el.classList.add('show');
        toast('请在地图上点击你的真实位置', 'success');
    }

    function exitCalibrate() {
        calibrateMode = false;
        $('mapWrap').classList.remove('calibrating');
        $('calibrateHint').classList.remove('show');
    }

    /** 用户在地图上标了真实位置之后，统一走这里更新状态并重新查询 */
    function applyManualLocation(lat, lng) {
        state.myLat = lat;
        state.myLng = lng;
        state.lat = lat;
        state.lng = lng;
        state.accuracy = 0;
        state.locationSource = 'manual';
        state.locationName = '我校正的位置';
        $('addrSearch').value = state.locationName;
        saveLocation(lat, lng, '我校正的位置');
        toast('已按你标记的位置重新查询，并记住这个位置', 'success');
        refresh();
    }

    var SAVED_LOC_KEY = 'lbs_saved_location';

    /**
     * 记住手动校正过的位置。
     *
     * 【为什么需要】自动定位在校园/宿舍这类 WiFi 未收录的地方必然不准，
     * 每次打开都要手动校正一遍太烦。真实产品（美团、滴滴）也都会记住用户的常用位置。
     * 只存手动校正的结果，不存自动定位结果——自动定位可能本身就是错的。
     */
    function saveLocation(lat, lng, name) {
        try {
            localStorage.setItem(SAVED_LOC_KEY, JSON.stringify({
                lat: lat, lng: lng, name: name, ts: Date.now()
            }));
        } catch (e) {
            // 隐私模式下 localStorage 不可写，忽略即可
        }
    }

    function loadSavedLocation() {
        try {
            var raw = localStorage.getItem(SAVED_LOC_KEY);
            if (!raw) return null;
            var d = JSON.parse(raw);
            // 超过 7 天就作废，避免用户搬了地方还在用旧坐标
            if (!d || typeof d.lat !== 'number' || Date.now() - d.ts > 7 * 86400000) {
                return null;
            }
            return d;
        } catch (e) {
            return null;
        }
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
            return ''
                + '<div class="' + cardCls + '" data-id="' + c.id + '">'
                + '  <div class="coupon-face">'
                + '    <div class="value">' + esc(c.valueLabel) + '</div>'
                + '    <div class="type">' + esc(c.typeLabel) + '</div>'
                + '  </div>'
                + '  <div class="coupon-body">'
                + '    <div class="coupon-title">' + esc(c.title) + '</div>'
                + '    <div class="coupon-meta">' + esc(c.scopeLabel)
                + '      <span style="color:#d1d5db">|</span> 还剩 ' + c.remainingStock + ' 张</div>'
                + '    <div class="stock-bar"><span style="width:' + pct.toFixed(0) + '%"></span></div>'
                + '    <div class="coupon-foot">'
                + '      <span class="distance-tag">' + esc(c.nearestStoreName) + ' '
                + esc(c.nearestDistanceText) + '</span>'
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
            return '<div class="store-row">'
                + '<div style="min-width:0;flex:1">'
                + '  <div class="name">' + esc(s.name) + '</div>'
                + '  <div class="addr">' + esc(s.address) + '</div>'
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
            + ' 至 ' + fmtTime(coupon.endAt) + '</div>';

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
                // 精度差就主动把「手动校正」摆出来，而不是假装定位很准
                if (state.accuracy > 300) {
                    showCalibrateHint(state.accuracy, address);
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
        if (window.BMap && window.BMap.Geolocation) {
            /*
             * 【参数必须放在构造函数里】百度 Geolocation 的 enableHighAccuracy / timeout
             * 只有在 new 的时候传才可靠；放在 getCurrentPosition 的第二个参数里，
             * 部分版本会被忽略，结果是它很快放弃精确定位、直接回退成 IP 定位（典型精度 ±1999 米）。
             *
             * 【为什么要重试】WiFi 定位第一次经常只拿到 IP 兜底，第二次、第三次才命中热点。
             * 百度官网之所以看起来更准，很大一部分原因是它愿意等、愿意重试。
             */
            var geo = new window.BMap.Geolocation({
                enableHighAccuracy: true,
                timeout: 20000,
                maximumAge: 0
            });
            var attempt = 0;

            function tryLocate() {
                attempt++;
                geo.getCurrentPosition(function (r) {
                    var ok = this.getStatus() === window.BMAP_STATUS_SUCCESS && r.point;

                    // 精度差且还有重试机会：再来一次，WiFi 命中往往发生在后几次
                    if (ok && r.accuracy > 500 && attempt < 3) {
                        toast('正在精确定位（第 ' + (attempt + 1) + ' 次尝试）…', 'success');
                        setTimeout(tryLocate, 600);
                        return;
                    }

                    if (ok) {
                        // 百度定位返回 BD-09，必须转成 GCJ-02 再交给后端算距离
                        var gcj = bd09ToGcj02(r.point.lat, r.point.lng);
                        var addr = (r.address
                            && (r.address.province + r.address.city + r.address.district + r.address.street))
                            || '我的位置';
                        done(gcj[0], gcj[1], r.accuracy, addr, 'html5');
                    } else {
                        fallbackBrowserLocate(done, fail);
                    }
                }, { enableHighAccuracy: true });
            }

            tryLocate();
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
        if (!window.BMap || !window.BMap.LocalSearch) {
            cb([]);
            return;
        }

        var finished = false;

        function handle(results) {
            if (finished) return;
            finished = true;
            if (!results) {
                cb([]);
                return;
            }
            var count = results.getCurrentNumPois ? results.getCurrentNumPois() : 0;
            var list = [];
            for (var i = 0; i < count; i++) {
                var poi = results.getPoi(i);
                if (!poi || !poi.point) continue;
                // 百度 POI 的坐标也是 BD-09，转回 GCJ-02 保证全链路一致
                var gcj = bd09ToGcj02(poi.point.lat, poi.point.lng);
                list.push({
                    name: poi.title,
                    full: [poi.province, poi.city, poi.area, poi.address].filter(Boolean).join(' '),
                    lat: gcj[0],
                    lng: gcj[1]
                });
            }
            cb(list);
        }

        if (!searchPlace._service) {
            // 第一个参数传「全国」，避免只搜当前视野；renderOptions 关掉自动打点
            searchPlace._service = new window.BMap.LocalSearch('全国', {
                onSearchComplete: handle,
                renderOptions: { map: null, panel: null }
            });
        } else {
            searchPlace._service.setSearchCompleteCallback(handle);
        }
        searchPlace._service.search(keyword);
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

    // ---------------------------------------------------------------- 事件绑定

    function bindEvents() {
        $('btnLocate').addEventListener('click', locate);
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
                if (calibrateMode) {
                    exitCalibrate();
                    toast('已取消位置校正', 'error');
                }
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

    // 如果之前手动校正过位置，直接用它，省去每次重校
    var savedLoc = loadSavedLocation();
    if (savedLoc) {
        state.lat = savedLoc.lat;
        state.lng = savedLoc.lng;
        state.myLat = savedLoc.lat;
        state.myLng = savedLoc.lng;
        state.locationName = savedLoc.name || '上次的位置';
        $('addrSearch').value = state.locationName;
    }

    refresh();

    // 地图是渐进增强：先让雷达图渲染出来，再后台尝试加载百度地图接管左侧视图
    loadBMap(function (ok) {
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
