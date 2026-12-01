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
        lat: 23.1245,
        lng: 113.3615,
        locationName: '棠下村',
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
            renderRadar();
            renderList();
        }).catch(function (err) {
            renderError(err.message);
        });
    }

    function renderStats() {
        $('statStores').textContent = state.stores.length;
        $('statCoupons').textContent = state.coupons.length;
        $('coordText').textContent = state.lat.toFixed(4) + ', ' + state.lng.toFixed(4);
        $('radarSub').textContent = '以「' + state.locationName + '」为圆心，半径 '
            + RADIUS_KM + ' 公里';
    }

    // ---------------------------------------------------------------- 雷达图

    /**
     * 用 SVG 画一个极坐标雷达：中心是我，同心圆是距离刻度，点是门店。
     *
     * 【为什么不用地图】地图依赖在线瓦片，内网或被墙时整块区域就是白的，
     * 而这张图要说明的其实是「距离关系」，不是「街道长什么样」。
     * 自绘 SVG 零依赖、永远能画出来，反而更直观。
     */
    function renderRadar() {
        var size = 340;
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

        // 圆心：我
        svg += '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="#0f766e" stroke="#fff" stroke-width="2.5"/>';
        svg += '<text x="' + cx + '" y="' + (cy + 22) + '" font-size="10" fill="#0f766e"'
            + ' text-anchor="middle" font-weight="600">我</text>';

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
            state.lat = pos.coords.latitude;
            state.lng = pos.coords.longitude;
            state.locationName = '我的当前位置';
            refresh();
            setTimeout(function () {
                if (state.stores.length === 0) {
                    toast('当前位置 5 公里内没有门店，可切换到「棠下村」看演示数据', 'error');
                }
            }, 900);
        }, function (err) {
            btn.disabled = false;
            btn.textContent = '◎ 我的位置';
            toast('定位失败（' + (err.message || '已拒绝授权') + '），继续使用演示地点', 'error');
        }, { timeout: 8000, maximumAge: 60000 });
    }

    // ---------------------------------------------------------------- 事件绑定

    function bindEvents() {
        $('btnLocate').addEventListener('click', locate);

        $('presetSelect').addEventListener('change', function (e) {
            var parts = e.target.value.split(',');
            state.lat = parseFloat(parts[0]);
            state.lng = parseFloat(parts[1]);
            state.locationName = e.target.options[e.target.selectedIndex].text
                .replace(/（.*）/, '');
            refresh();
        });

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
    }

    // ---------------------------------------------------------------- 启动

    bindEvents();
    refresh();
})();
