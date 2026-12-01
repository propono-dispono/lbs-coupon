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

    /**
     * 内置地点库。
     *
     * 【为什么要自己存一份】精确到街道的地址搜索需要高德/腾讯的地理编码 API（要申请 Key），
     * 而免费的 OpenStreetMap Nominatim 在当前网络下连不通（CONNECT 502）。
     * 为了让「输入任意城市名都能定位过去」不依赖外部服务，把全国主要城市与广深地标的坐标内置一份。
     * 坐标采用 GCJ-02，与高德瓦片同一坐标系，转换都不需要，直接可用。
     */
    var PLACES = [
        { name: '北京', full: '北京市 · 天安门', lat: 39.9087, lng: 116.3975 },
        { name: '天津', full: '天津市 · 意式风情区', lat: 39.1340, lng: 117.2010 },
        { name: '石家庄', full: '石家庄市 · 北国商城', lat: 38.0420, lng: 114.5140 },
        { name: '太原', full: '太原市 · 五一广场', lat: 37.8700, lng: 112.5490 },
        { name: '呼和浩特', full: '呼和浩特市', lat: 40.8420, lng: 111.7490 },
        { name: '沈阳', full: '沈阳市 · 中街', lat: 41.8050, lng: 123.4580 },
        { name: '长春', full: '长春市 · 人民广场', lat: 43.8830, lng: 125.3230 },
        { name: '哈尔滨', full: '哈尔滨市 · 中央大街', lat: 45.7740, lng: 126.6170 },
        { name: '上海', full: '上海市 · 人民广场', lat: 31.2304, lng: 121.4737 },
        { name: '南京', full: '南京市 · 新街口', lat: 32.0422, lng: 118.7842 },
        { name: '杭州', full: '杭州市 · 西湖', lat: 30.2459, lng: 120.1487 },
        { name: '苏州', full: '苏州市 · 观前街', lat: 31.3044, lng: 120.6199 },
        { name: '合肥', full: '合肥市 · 天鹅湖', lat: 31.8200, lng: 117.2270 },
        { name: '福州', full: '福州市 · 三坊七巷', lat: 26.0740, lng: 119.2960 },
        { name: '厦门', full: '厦门市 · 中山路', lat: 24.4790, lng: 118.0890 },
        { name: '南昌', full: '南昌市 · 八一广场', lat: 28.6820, lng: 115.8930 },
        { name: '济南', full: '济南市 · 泉城广场', lat: 36.6660, lng: 117.0210 },
        { name: '青岛', full: '青岛市 · 五四广场', lat: 36.0670, lng: 120.3840 },
        { name: '郑州', full: '郑州市 · 二七广场', lat: 34.7570, lng: 113.6650 },
        { name: '武汉', full: '武汉市 · 黄鹤楼', lat: 30.5449, lng: 114.3025 },
        { name: '长沙', full: '长沙市 · 五一广场', lat: 28.1960, lng: 112.9770 },
        { name: '广州', full: '广州市 · 珠江新城', lat: 23.1189, lng: 113.3232 },
        { name: '深圳', full: '深圳市 · 市民中心', lat: 22.5431, lng: 114.0645 },
        { name: '南宁', full: '南宁市 · 朝阳广场', lat: 22.8170, lng: 108.3200 },
        { name: '海口', full: '海口市 · 骑楼老街', lat: 20.0450, lng: 110.3420 },
        { name: '重庆', full: '重庆市 · 解放碑', lat: 29.5585, lng: 106.5770 },
        { name: '成都', full: '成都市 · 天府广场', lat: 30.6572, lng: 104.0665 },
        { name: '贵阳', full: '贵阳市 · 喷水池', lat: 26.5800, lng: 106.6300 },
        { name: '昆明', full: '昆明市 · 南屏街', lat: 25.0390, lng: 102.7100 },
        { name: '拉萨', full: '拉萨市 · 布达拉宫', lat: 29.6570, lng: 91.1170 },
        { name: '西安', full: '西安市 · 钟楼', lat: 34.2610, lng: 108.9450 },
        { name: '兰州', full: '兰州市 · 东方红广场', lat: 36.0610, lng: 103.8270 },
        { name: '西宁', full: '西宁市', lat: 36.6170, lng: 101.7780 },
        { name: '银川', full: '银川市', lat: 38.4870, lng: 106.2310 },
        { name: '乌鲁木齐', full: '乌鲁木齐市 · 大巴扎', lat: 43.7928, lng: 87.6177 },
        { name: '香港', full: '香港 · 中环', lat: 22.2820, lng: 114.1580 },
        { name: '澳门', full: '澳门 · 议事亭前地', lat: 22.1970, lng: 113.5390 },
        { name: '台北', full: '台北 · 101', lat: 25.0340, lng: 121.5650 },
        { name: '大学城南', full: '广州 · 大学城南地铁站', lat: 23.0470, lng: 113.3970 },
        { name: '广州南站', full: '广州 · 广州南站', lat: 22.9890, lng: 113.2640 },
        { name: '白云机场', full: '广州 · 白云国际机场', lat: 23.3920, lng: 113.3090 },
        { name: '广州塔', full: '广州 · 小蛮腰', lat: 23.1066, lng: 113.3245 },
        { name: '北京路', full: '广州 · 北京路步行街', lat: 23.1250, lng: 113.2640 },
        { name: '深圳北站', full: '深圳 · 深圳北站', lat: 22.6100, lng: 114.0290 },
        { name: '世界之窗', full: '深圳 · 世界之窗', lat: 22.5390, lng: 113.9740 }
    ];

    // ---------------------------------------------------------------- 地图

    /**
     * 地图采用「渐进增强」：页面先用自绘雷达图渲染（立刻有内容），
     * 同时在后台异步加载 Leaflet + 高德瓦片；加载成功再切换成真实地图，
     * 失败（企业内网很常见）就什么都不做，雷达图继续用。
     *
     * 【为什么这么做】直接把地图写死在 HTML 里，一旦瓦片被墙，整块区域就是空白，
     * 面试现场会出现「左边全白、右边有券」的诡异画面。渐进增强保证任何网络下都有东西可看。
     */
    var LEAFLET_VER = '1.9.4';
    var mapState = {
        ready: false,
        map: null,
        markers: [],
        circle: null,
        meMarker: null,
        linkLine: null,
        tileLoaded: false
    };

    /** 动态加载 Leaflet 的 CSS 与 JS，6 秒超时就认定不可用 */
    function loadLeaflet(done) {
        if (window.L) {
            done(true);
            return;
        }
        var pending = 2;
        var settled = false;
        var timer = setTimeout(function () {
            if (!settled) {
                settled = true;
                done(false);
            }
        }, 6000);

        function finish() {
            if (settled) return;
            if (--pending === 0) {
                settled = true;
                clearTimeout(timer);
                done(!!window.L);
            }
        }

        function abort() {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            done(false);
        }

        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@' + LEAFLET_VER + '/dist/leaflet.css';
        link.onload = finish;
        link.onerror = abort;
        document.head.appendChild(link);

        var js = document.createElement('script');
        js.src = 'https://unpkg.com/leaflet@' + LEAFLET_VER + '/dist/leaflet.js';
        js.async = true;
        js.onload = finish;
        js.onerror = abort;
        document.head.appendChild(js);
    }

    /**
     * 初始化地图容器。
     *
     * 【坐标系】高德瓦片本身是按 GCJ-02 渲染的，所以只要传入的经纬度也是 GCJ-02，
     * 点位就会和底图对齐，不需要额外纠偏。本项目的门店数据统一按 GCJ-02 录入，
     * 而浏览器定位返回的是 WGS-84，所以在 locate() 里做了一次 WGS-84 → GCJ-02 转换。
     */
    function initMap() {
        var el = $('map');
        mapState.map = window.L.map(el, {
            zoomControl: true,
            attributionControl: false,
            scrollWheelZoom: true
        }).setView([state.lat, state.lng], 14);

        var tiles = window.L.tileLayer(
            'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
            { subdomains: ['1', '2', '3', '4'], maxZoom: 18, minZoom: 3 }
        ).addTo(mapState.map);

        tiles.on('tileload', function () {
            mapState.tileLoaded = true;
        });

        // 容器可能在布局完成前就初始化了，下一帧强制重算一次尺寸
        setTimeout(function () {
            if (mapState.map) mapState.map.invalidateSize();
        }, 120);

        // 3 秒内一张瓦片都没加载出来（被墙 / 内网 / 域名不通），退回雷达图
        setTimeout(function () {
            if (!mapState.tileLoaded) {
                $('mapWrap').classList.remove('has-map');
                mapState.ready = false;
                renderRadar();
            }
        }, 3200);

        // 撤掉雷达图覆盖层，露出地图
        $('mapWrap').classList.add('has-map');
        mapState.ready = true;
    }

    /** 按当前坐标与券数据刷新地图上的标记、5 公里圈与视野 */
    function updateMap() {
        var L = window.L;
        var map = mapState.map;
        if (!map) return;

        mapState.markers.forEach(function (m) { map.removeLayer(m); });
        mapState.markers = [];
        if (mapState.circle) map.removeLayer(mapState.circle);
        if (mapState.meMarker) map.removeLayer(mapState.meMarker);
        if (mapState.linkLine) map.removeLayer(mapState.linkLine);

        // 我的实际位置（绿点）。没定位过就退化到当前浏览中心，并在弹窗里说明
        var hasMyLoc = state.myLat !== null && state.myLng !== null;
        var meLat = hasMyLoc ? state.myLat : state.lat;
        var meLng = hasMyLoc ? state.myLng : state.lng;
        var meTitle = hasMyLoc
            ? '我的实际位置' + (state.accuracy ? '（±' + state.accuracy + ' 米）' : '')
            : '当前位置（未定位，显示为浏览中心）';

        mapState.meMarker = L.marker([meLat, meLng], {
            icon: L.divIcon({
                className: '',
                html: '<span class="me-dot"></span>',
                iconSize: [18, 18],
                iconAnchor: [9, 9]
            }),
            zIndexOffset: 1000
        }).addTo(map).bindPopup(
            '<div class="map-pop-name">' + meTitle + '</div>'
            + '<div class="map-pop-meta">' + meLat.toFixed(5) + ', ' + meLng.toFixed(5) + '</div>'
        );

        // 浏览中心和我的位置不重合时，画一条虚线把两者连起来，直观表达「我看的不是我脚下」
        var offset = hasMyLoc
            && (Math.abs(meLat - state.lat) > 1e-6 || Math.abs(meLng - state.lng) > 1e-6);
        if (offset) {
            mapState.linkLine = L.polyline([[meLat, meLng], [state.lat, state.lng]], {
                color: '#16a34a',
                weight: 1.5,
                opacity: 0.55,
                dashArray: '4 6'
            }).addTo(map);
        }

        // 5 公里范围圈
        mapState.circle = L.circle([state.lat, state.lng], {
            radius: RADIUS_KM * 1000,
            color: '#0f766e',
            weight: 2,
            opacity: 0.75,
            fillColor: '#0f766e',
            fillOpacity: 0.045,
            dashArray: '8 8'
        }).addTo(map);

        // 每家门店在「我附近」有几张可领券
        var couponCount = {};
        state.coupons.forEach(function (c) {
            (c.availableStores || []).forEach(function (s) {
                couponCount[s.id] = (couponCount[s.id] || 0) + 1;
            });
        });

        state.stores.forEach(function (s) {
            var n = couponCount[s.id] || 0;
            var marker = L.marker([s.lat, s.lng], {
                icon: L.divIcon({
                    className: '',
                    html: '<span class="map-dot' + (n > 0 ? ' active' : '') + '"></span>',
                    iconSize: [16, 16],
                    iconAnchor: [8, 8]
                })
            }).addTo(map);

            marker.bindPopup(
                '<div class="map-pop-name">' + esc(s.name) + '</div>'
                + '<div class="map-pop-meta">' + esc(s.address) + '</div>'
                + '<div class="map-pop-meta" style="margin-top:4px">距你 ' + esc(s.distanceText) + '</div>'
                + (n > 0
                    ? '<span class="map-pop-badge">' + n + ' 张券可领</span>'
                    : '<span class="map-pop-badge none">暂无可用券</span>')
            );
            mapState.markers.push(marker);
        });

        // 视野：框住「浏览中心 + 我的位置 + 所有附近门店」，三者都要在画面里
        if (state.stores.length) {
            var bounds = L.latLngBounds([[state.lat, state.lng], [meLat, meLng]]);
            state.stores.forEach(function (s) { bounds.extend([s.lat, s.lng]); });
            map.fitBounds(bounds.pad(0.2), { maxZoom: 15, animate: false });
        } else {
            // 没有门店时必须以「浏览中心」为准。
            // 这里曾经写成 meLat/meLng，导致搜「北京」这种没有门店的地方时，
            // 地图又被拉回到我的真实位置，看起来像「搜索没生效」。
            map.setView([state.lat, state.lng], 13, { animate: false });
        }
        // 内容变化后尺寸可能又变了，再算一次
        map.invalidateSize();
    }

    /** 统一入口：能画地图就画地图，否则退回雷达图 */
    function renderMapOrRadar() {
        if (mapState.ready) {
            updateMap();
        } else {
            renderRadar();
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
        if (!navigator.geolocation) {
            toast('当前浏览器不支持定位，已使用演示地点', 'error');
            return;
        }
        var btn = $('btnLocate');
        btn.disabled = true;
        btn.textContent = '定位中…';

        navigator.geolocation.getCurrentPosition(function (pos) {
            btn.disabled = false;
            btn.textContent = '◎ 我的位置';
            // 浏览器给的是 WGS-84，统一转成 GCJ-02 再参与距离计算与打点
            var gcj = wgs84ToGcj02(pos.coords.latitude, pos.coords.longitude);
            state.myLat = gcj[0];
            state.myLng = gcj[1];
            // 定位后默认把浏览中心也拉回自己身上
            state.lat = gcj[0];
            state.lng = gcj[1];
            state.accuracy = Math.round(pos.coords.accuracy || 0);
            state.locationName = '我的位置';
            $('addrSearch').value = '我的位置';
            refresh();
            setTimeout(function () {
                if (state.stores.length === 0) {
                    toast('你附近 5 公里没有门店，试试搜索「大学城」「天河公园」', 'error');
                } else {
                    // 报出最近门店与距离，用户一眼就能判断定位准不准
                    var nearest = state.stores[0];
                    toast('已定位（±' + state.accuracy + ' 米），最近门店：'
                        + nearest.name + ' ' + nearest.distanceText, 'success');
                }
            }, 900);
        }, function (err) {
            btn.disabled = false;
            btn.textContent = '◎ 我的位置';
            toast('定位失败（' + (err.message || '已拒绝授权') + '），继续使用演示地点', 'error');
        }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    }

    // ---------------------------------------------------------------- 地址搜索

    var searchTimer = null;

    /**
     * 地址搜索框：输入关键词 → 后端模糊匹配门店 → 下拉建议 → 选中即切换到该门店位置。
     *
     * 【为什么不用下拉预设】预设只能覆盖几个写死的点，用户想去哪就去哪。
     * 搜索走的是真实门店库（65 家），输入「大学城」「天河」「华强北」都能命中，
     * 选中后等于把「我的位置」挪到那家门店，后续 5 公里匹配完全一样。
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
            // 300ms 防抖：连续输入时只发最后一次请求，避免每敲一个字打一次接口
            searchTimer = setTimeout(function () {
                // 本地地点库同步匹配（瞬时），门店库走接口
                var places = PLACES.filter(function (p) {
                    return p.name.indexOf(kw) >= 0 || p.full.indexOf(kw) >= 0;
                }).slice(0, 6);

                api('/api/stores/search?keyword=' + encodeURIComponent(kw))
                    .then(function (stores) { renderSuggest(stores, places, kw); })
                    .catch(function () { renderSuggest([], places, kw); });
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
            if (e.key === 'Escape') closeModal();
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
    refresh();

    // 地图是渐进增强：先让雷达图渲染出来，再后台尝试加载 Leaflet 接管左侧视图
    loadLeaflet(function (ok) {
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
            $('mapWrap').classList.add('no-map');
            renderRadar();
        }
    });
})();
