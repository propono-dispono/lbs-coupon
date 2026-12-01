/**
 * 运营后台：券 / 门店 / 商品 的维护。
 *
 * 【关于令牌存储】刻意不用 localStorage，只用 sessionStorage。
 * 令牌放 localStorage 意味着关掉浏览器一年后它还躺在那里，任何一段注入脚本都能读走；
 * sessionStorage 关标签页即失效，对「演示用固定令牌」这个场景是更合适的选择。
 */
(function () {
    'use strict';

    var TOKEN_KEY = 'lbs_admin_token';
    var token = sessionStorage.getItem(TOKEN_KEY) || 'dev-admin-token-change-me';

    var state = {
        tab: 'coupons',
        coupons: [],
        stores: [],
        products: [],
        users: [],
        claims: [],
        /** 从「用户」页点「查看持券」带过来的筛选条件 */
        claimFilterUserId: null,
        editing: null
    };

    /** 后端返回的是 ISO 格式 2026-12-01T19:13:14，表格里显示成 2026-12-01 19:13 */
    function fmtTime(t) {
        if (!t) return '-';
        return String(t).replace('T', ' ').substring(0, 16);
    }

    var $ = function (id) { return document.getElementById(id); };

    // ---------------------------------------------------------------- 基础

    function esc(s) {
        if (s === null || s === undefined) return '';
        return String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    var toastTimer = null;

    function toast(msg, type) {
        var el = $('toast');
        el.textContent = msg;
        el.className = 'toast show ' + (type || '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.className = 'toast ' + (type || ''); }, 2600);
    }

    /** 管理端请求：统一带上 X-Admin-Token，并把 401 翻译成人话 */
    function api(path, options) {
        var opt = options || {};
        return fetch(path, {
            method: opt.method || 'GET',
            headers: {
                'Content-Type': 'application/json',
                'X-Admin-Token': token
            },
            body: opt.body
        }).then(function (res) {
            return res.json().catch(function () {
                return { code: -1, message: '响应解析失败' };
            }).then(function (body) {
                if (res.status === 401) {
                    setTokenState(false);
                    throw new Error('管理令牌不正确，请检查后重试');
                }
                if (!res.ok || body.code !== 0) {
                    throw new Error(body.message || ('请求失败（HTTP ' + res.status + '）'));
                }
                return body.data;
            });
        });
    }

    function setTokenState(ok) {
        var el = $('tokenState');
        if (ok) {
            el.textContent = '已连接';
            el.className = 'token-state ok';
        } else {
            el.textContent = '令牌无效';
            el.className = 'token-state bad';
        }
    }

    // ---------------------------------------------------------------- 数据加载

    function loadAll() {
        return Promise.all([
            api('/api/admin/coupons'),
            api('/api/admin/stores'),
            api('/api/admin/products'),
            api('/api/admin/users'),
            api('/api/admin/claims')
        ]).then(function (r) {
            state.coupons = r[0];
            state.stores = r[1];
            state.products = r[2];
            state.users = r[3];
            state.claims = r[4];
            $('badgeCoupons').textContent = state.coupons.length;
            $('badgeStores').textContent = state.stores.length;
            $('badgeProducts').textContent = state.products.length;
            $('badgeUsers').textContent = state.users.length;
            $('badgeClaims').textContent = state.claims.length;
            setTokenState(true);
            render();
            loadStats();
        }).catch(function (err) {
            setTokenState(false);
            toast(err.message, 'error');
            // 令牌失效或没登录，退回登录门，而不是停在一个空表格上
            sessionStorage.removeItem('lbs_admin_logged');
            $('loginMask').classList.remove('hide');
        });
    }

    /** 只刷新领取记录（用户页点「查看持券」时用，不必全量重载） */
    function reloadClaims(userId) {
        state.claimFilterUserId = userId || null;
        var url = '/api/admin/claims' + (userId ? '?userId=' + userId : '');
        return api(url).then(function (list) {
            state.claims = list;
            $('badgeClaims').textContent = list.length;
            state.tab = 'claims';
            document.querySelectorAll('.side-item').forEach(function (el) {
                el.classList.toggle('active', el.getAttribute('data-tab') === 'claims');
            });
            render();
            if (userId) {
                var u = state.users.find(function (x) { return x.id === userId; });
                toast('已筛选：' + (u ? u.nickname : '用户' + userId) + ' 的 ' + list.length + ' 条记录', 'success');
            }
        }).catch(function (err) {
            toast(err.message, 'error');
        });
    }

    // ---------------------------------------------------------------- 总览

    /**
     * 顶部统计卡片。
     *
     * 【为什么放这几个指标】运营一进后台最想知道的是「有多少券在跑、领出去多少、
     * 哪些快没了」，而不是先看到一张几百行的表格。
     */
    function loadStats() {
        api('/api/admin/stats').then(function (s) {
            $('statCards').innerHTML = ''
                + card('上架 / 总券数', s.couponOnline + ' / ' + s.couponTotal, '')
                + card('门店总数', s.storeTotal, '')
                + card('商品总数', s.productTotal, '')
                + card('累计领取', s.claimedTotal, '')
                + card('库存告警', s.lowStockCount, s.lowStockCount > 0 ? 'warn' : '');
        }).catch(function () {
            $('statCards').innerHTML = '';
        });
    }

    function card(label, value, cls) {
        return '<div class="stat-card ' + cls + '">'
            + '<div class="label">' + label + '</div>'
            + '<div class="value">' + value + '</div>'
            + '</div>';
    }

    // ---------------------------------------------------------------- 渲染

    var TABS = {
        coupons: { title: '优惠券', hint: '券可用门店决定它在哪些位置能被看到', readonly: false },
        stores: { title: '门店', hint: '门店经纬度是 LBS 匹配的唯一依据', readonly: false },
        products: { title: '商品', hint: '限商品的券会用到这些数据', readonly: false },
        users: { title: '用户', hint: '昵称登录产生的账号，持券数用于核对限领是否生效', readonly: true },
        claims: { title: '领取记录', hint: '谁在什么时候领了什么券、去了哪家店、现在什么状态', readonly: true }
    };

    function render() {
        var conf = TABS[state.tab];
        $('pageTitle').textContent = conf.title;
        $('pageHint').textContent = conf.hint;

        // 只读页（用户、领取记录）不提供「新增」按钮
        var createBtn = $('btnCreate');
        if (conf.readonly) {
            createBtn.style.display = 'none';
        } else {
            createBtn.style.display = '';
            createBtn.textContent = '+ 新增' + conf.title;
        }

        if (state.tab === 'coupons') renderCoupons();
        else if (state.tab === 'stores') renderStores();
        else if (state.tab === 'products') renderProducts();
        else if (state.tab === 'users') renderUsers();
        else renderClaims();
    }

    /** 用户列表：昵称、会员等级、持券数、未使用数 */
    function renderUsers() {
        $('tableHead').innerHTML = '<tr>'
            + '<th style="width:70px">ID</th>'
            + '<th>昵称</th>'
            + '<th>手机号</th>'
            + '<th style="width:110px">会员等级</th>'
            + '<th style="width:100px">累计领取</th>'
            + '<th style="width:100px">未使用</th>'
            + '<th style="width:120px">操作</th>'
            + '</tr>';

        if (!state.users.length) {
            $('tableBody').innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px;color:#9ca3af">还没有用户，去消费者端输个昵称登录就会生成</td></tr>';
            return;
        }

        $('tableBody').innerHTML = state.users.map(function (u) {
            return '<tr>'
                + '<td>' + u.id + '</td>'
                + '<td><b>' + esc(u.nickname) + '</b></td>'
                + '<td style="color:#6b7280">' + esc(u.phoneMasked || '-') + '</td>'
                + '<td>' + esc(u.levelName || '-') + '</td>'
                + '<td>' + (u.claimedCount || 0) + '</td>'
                + '<td>' + (u.unusedCount || 0) + '</td>'
                + '<td><button class="btn-link" data-userclaims="' + u.id + '">查看持券</button></td>'
                + '</tr>';
        }).join('');
    }

    /** 领取记录：用户、券、门店、状态、时间、商品 */
    function renderClaims() {
        $('tableHead').innerHTML = '<tr>'
            + '<th style="width:70px">ID</th>'
            + '<th style="width:110px">用户</th>'
            + '<th>优惠券</th>'
            + '<th>领取门店</th>'
            + '<th style="width:90px">状态</th>'
            + '<th style="width:160px">领取时间</th>'
            + '<th>可用商品</th>'
            + '</tr>';

        if (!state.claims.length) {
            $('tableBody').innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px;color:#9ca3af">还没有领取记录，去消费者端领一张券就会出现在这里</td></tr>';
            return;
        }

        $('tableBody').innerHTML = state.claims.map(function (r) {
            var products = (r.productNames && r.productNames.length)
                ? r.productNames.join('、')
                : '<span style="color:#9ca3af">全品可用</span>';
            var statusColor = r.status === 'USED' ? '#6b7280'
                : (r.status === 'EXPIRED' ? '#dc2626' : '#047857');
            return '<tr>'
                + '<td>' + r.id + '</td>'
                + '<td><b>' + esc(r.userNickname || ('用户' + r.userId)) + '</b></td>'
                + '<td>' + esc(r.couponTitle) + ' <span style="color:#dc2626">' + esc(r.couponValueLabel) + '</span></td>'
                + '<td>' + esc(r.storeName || '-')
                + (r.storeBusinessHours ? '<div style="font-size:11.5px;color:#9ca3af">营业 ' + esc(r.storeBusinessHours) + '</div>' : '')
                + '</td>'
                + '<td style="color:' + statusColor + '">' + esc(r.statusLabel) + '</td>'
                + '<td style="color:#6b7280;font-size:12.5px">' + fmtTime(r.claimedAt) + '</td>'
                + '<td style="font-size:12.5px">' + products + '</td>'
                + '</tr>';
        }).join('');
    }

    function renderCoupons() {
        $('tableHead').innerHTML = '<tr>'
            + '<th>ID</th><th>标题</th><th>面额</th><th>范围</th>'
            + '<th>可用门店</th><th>可用商品</th><th>库存</th><th>状态</th><th style="width:150px">操作</th>'
            + '</tr>';

        if (!state.coupons.length) {
            $('tableBody').innerHTML = '<tr><td colspan="9" style="text-align:center;padding:32px;color:#9ca3af">暂无数据</td></tr>';
            return;
        }

        $('tableBody').innerHTML = state.coupons.map(function (c) {
            var value = c.type === 'DISCOUNT'
                ? (c.discountBp / 1000) + ' 折'
                : '¥' + ((c.faceValueCents || 0) / 100);
            if (c.type === 'THRESHOLD') {
                value = '满' + ((c.thresholdCents || 0) / 100) + '减' + ((c.faceValueCents || 0) / 100);
            }
            var scopeTag = { ALL: 'tag-blue', STORE: 'tag-green', PRODUCT: 'tag-amber' }[c.scope] || 'tag-gray';
            var scopeName = { ALL: '全场', STORE: '限门店', PRODUCT: '限商品' }[c.scope] || c.scope;
            var storeText = c.scope === 'ALL'
                ? '<span class="tag tag-blue">全部门店</span>'
                : (c.storeNames.length
                    ? esc(c.storeNames.slice(0, 2).join('、')) + (c.storeNames.length > 2 ? ' 等 ' + c.storeNames.length + ' 家' : '')
                    : '<span class="tag tag-red">未绑定</span>');
            var productText = c.productNames.length
                ? esc(c.productNames.join('、'))
                : '<span style="color:#9ca3af">全场商品</span>';

            return '<tr>'
                + '<td class="num">' + c.id + '</td>'
                + '<td><b>' + esc(c.title) + '</b></td>'
                + '<td class="num">' + value + '</td>'
                + '<td><span class="tag ' + scopeTag + '">' + scopeName + '</span></td>'
                + '<td style="max-width:190px">' + storeText + '</td>'
                + '<td style="max-width:150px">' + productText + '</td>'
                + '<td class="num">' + (c.totalStock - c.claimedCount) + ' / ' + c.totalStock + '</td>'
                + '<td>' + (c.status === 1
                    ? '<span class="tag tag-green">上架</span>'
                    : '<span class="tag tag-gray">下架</span>') + '</td>'
                + '<td>'
                + '  <button class="link-btn" data-act="edit" data-id="' + c.id + '">编辑</button>'
                + '  <button class="link-btn" data-act="toggle" data-id="' + c.id + '">'
                + (c.status === 1 ? '下架' : '上架') + '</button>'
                + '  <button class="link-btn danger" data-act="del" data-id="' + c.id + '">删除</button>'
                + '</td>'
                + '</tr>';
        }).join('');
    }

    function renderStores() {
        $('tableHead').innerHTML = '<tr>'
            + '<th>ID</th><th>门店名称</th><th>城市</th><th>地址</th>'
            + '<th>纬度</th><th>经度</th><th>状态</th><th style="width:120px">操作</th></tr>';

        if (!state.stores.length) {
            $('tableBody').innerHTML = '<tr><td colspan="8" style="text-align:center;padding:32px;color:#9ca3af">暂无数据</td></tr>';
            return;
        }

        $('tableBody').innerHTML = state.stores.map(function (s) {
            return '<tr>'
                + '<td class="num">' + s.id + '</td>'
                + '<td><b>' + esc(s.name) + '</b></td>'
                + '<td>' + esc(s.city) + '</td>'
                + '<td style="max-width:280px;color:#6b7280">' + esc(s.address) + '</td>'
                + '<td class="num">' + s.lat + '</td>'
                + '<td class="num">' + s.lng + '</td>'
                + '<td>' + (s.status === 1
                    ? '<span class="tag tag-green">营业</span>'
                    : '<span class="tag tag-gray">停业</span>') + '</td>'
                + '<td>'
                + '  <button class="link-btn" data-act="edit" data-id="' + s.id + '">编辑</button>'
                + '  <button class="link-btn danger" data-act="del" data-id="' + s.id + '">删除</button>'
                + '</td>'
                + '</tr>';
        }).join('');
    }

    function renderProducts() {
        $('tableHead').innerHTML = '<tr>'
            + '<th>ID</th><th>商品名称</th><th>SKU</th><th>售价</th><th>分类</th>'
            + '<th>状态</th><th style="width:120px">操作</th></tr>';

        if (!state.products.length) {
            $('tableBody').innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px;color:#9ca3af">暂无数据</td></tr>';
            return;
        }

        $('tableBody').innerHTML = state.products.map(function (p) {
            return '<tr>'
                + '<td class="num">' + p.id + '</td>'
                + '<td><b>' + esc(p.name) + '</b></td>'
                + '<td style="color:#6b7280">' + esc(p.sku || '-') + '</td>'
                + '<td class="num">¥' + ((p.priceCents || 0) / 100).toFixed(2) + '</td>'
                + '<td>' + esc(p.category || '-') + '</td>'
                + '<td>' + (p.status === 1
                    ? '<span class="tag tag-green">上架</span>'
                    : '<span class="tag tag-gray">下架</span>') + '</td>'
                + '<td>'
                + '  <button class="link-btn" data-act="edit" data-id="' + p.id + '">编辑</button>'
                + '  <button class="link-btn danger" data-act="del" data-id="' + p.id + '">删除</button>'
                + '</td>'
                + '</tr>';
        }).join('');
    }

    // ---------------------------------------------------------------- 券表单

    var TYPE_OPTIONS = [
        { v: 'CASH', t: '代金券（立减固定金额）' },
        { v: 'DISCOUNT', t: '折扣券（按比例打折）' },
        { v: 'THRESHOLD', t: '满减券（满 N 减 M）' }
    ];
    var SCOPE_OPTIONS = [
        { v: 'ALL', t: '全场通用（不绑定门店，附近任意门店可用）' },
        { v: 'STORE', t: '限指定门店（勾选的门店才可用）' },
        { v: 'PRODUCT', t: '限指定门店的指定商品' }
    ];

    function options(list, selected) {
        return list.map(function (o) {
            return '<option value="' + o.v + '"'
                + (o.v === selected ? ' selected' : '') + '>' + o.t + '</option>';
        }).join('');
    }

    function toLocalInput(iso) {
        if (!iso) return '';
        return String(iso).replace(' ', 'T').substring(0, 16);
    }

    function defaultEnd() {
        var d = new Date(Date.now() + 30 * 86400000);
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
            + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function defaultStart() {
        var d = new Date();
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
            + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function openCouponForm(coupon) {
        state.editing = coupon || null;
        var c = coupon || {
            type: 'THRESHOLD', scope: 'STORE', status: 1, totalStock: 100,
            perUserLimit: 1, thresholdCents: 0, startAt: defaultStart(), endAt: defaultEnd()
        };

        $('modalTitle').textContent = coupon ? '编辑优惠券 #' + coupon.id : '新增优惠券';

        var storeChecks = state.stores.map(function (s) {
            var checked = c.storeIds && c.storeIds.indexOf(s.id) >= 0 ? ' checked' : '';
            return '<label class="check-item"><input type="checkbox" class="store-check" value="' + s.id + '"'
                + checked + '>' + esc(s.name) + '</label>';
        }).join('');

        var productChecks = state.products.map(function (p) {
            var checked = c.productIds && c.productIds.indexOf(p.id) >= 0 ? ' checked' : '';
            return '<label class="check-item"><input type="checkbox" class="product-check" value="' + p.id + '"'
                + checked + '>' + esc(p.name) + '</label>';
        }).join('');

        $('modalBody').innerHTML = ''
            + '<div class="form-grid">'
            + '  <div class="field full"><label>券标题</label>'
            + '    <input id="fTitle" value="' + esc(c.title || '') + '" placeholder="如：满 30 减 8"></div>'
            + '  <div class="field"><label>券类型</label>'
            + '    <select id="fType">' + options(TYPE_OPTIONS, c.type) + '</select></div>'
            + '  <div class="field"><label>适用范围</label>'
            + '    <select id="fScope">' + options(SCOPE_OPTIONS, c.scope) + '</select></div>'

            + '  <div class="field" id="faceWrap"><label>减免金额（元）</label>'
            + '    <input id="fFace" type="number" step="0.01" min="0" value="'
            + ((c.faceValueCents || 0) / 100) + '"></div>'
            + '  <div class="field" id="discountWrap"><label>折扣</label>'
            + '    <input id="fDiscount" type="number" step="0.1" min="0.1" max="9.9" value="'
            + ((c.discountBp || 0) / 1000 || 8.5) + '">'
            + '    <span class="hint">8.5 表示 8.5 折</span></div>'
            + '  <div class="field" id="thresholdWrap"><label>使用门槛（元）</label>'
            + '    <input id="fThreshold" type="number" step="0.01" min="0" value="'
            + ((c.thresholdCents || 0) / 100) + '">'
            + '    <span class="hint">0 表示无门槛</span></div>'

            + '  <div class="field"><label>开始时间</label>'
            + '    <input id="fStart" type="datetime-local" value="' + toLocalInput(c.startAt) + '"></div>'
            + '  <div class="field"><label>结束时间</label>'
            + '    <input id="fEnd" type="datetime-local" value="' + toLocalInput(c.endAt) + '"></div>'
            + '  <div class="field"><label>总库存（张）</label>'
            + '    <input id="fStock" type="number" min="1" value="' + (c.totalStock || 100) + '"></div>'
            + '  <div class="field"><label>每人限领</label>'
            + '    <input id="fLimit" type="number" min="1" value="' + (c.perUserLimit || 1) + '"></div>'

            + '  <div class="field full"><label>券面说明</label>'
            + '    <textarea id="fDesc" placeholder="展示在详情页的使用规则">' + esc(c.description || '') + '</textarea></div>'

            + '  <div class="field full" id="storeWrap"><label>可用门店</label>'
            + '    <div class="check-grid">' + (storeChecks || '<span style="color:#9ca3af;font-size:13px">暂无门店</span>') + '</div>'
            + '    <span class="hint">LBS 匹配就是拿这些门店的坐标算距离，不勾选的券在附近不会出现</span></div>'

            + '  <div class="field full" id="productWrap"><label>可用商品</label>'
            + '    <div class="check-grid">' + (productChecks || '<span style="color:#9ca3af;font-size:13px">暂无商品</span>') + '</div>'
            + '    <span class="hint">不勾选表示该门店全部商品可用</span></div>'
            + '</div>';

        $('modal').classList.add('show');
        syncFormVisibility();
        $('fType').addEventListener('change', syncFormVisibility);
        $('fScope').addEventListener('change', syncFormVisibility);
        $('modalSave').onclick = saveCoupon;
    }

    /** 类型/范围切换时，只显示相关字段，避免用户填一堆用不上的东西 */
    function syncFormVisibility() {
        var type = $('fType').value;
        var scope = $('fScope').value;

        $('discountWrap').style.display = type === 'DISCOUNT' ? '' : 'none';
        $('faceWrap').style.display = type === 'DISCOUNT' ? 'none' : '';
        $('thresholdWrap').style.display = type === 'THRESHOLD' ? '' : 'none';

        $('storeWrap').style.display = scope === 'ALL' ? 'none' : '';
        $('productWrap').style.display = scope === 'PRODUCT' ? '' : 'none';
    }

    function collectCoupon() {
        var type = $('fType').value;
        var scope = $('fScope').value;
        var toCents = function (v) { return Math.round(parseFloat(v || 0) * 100); };
        var toIso = function (v) { return v ? (v.length === 16 ? v + ':00' : v) : null; };

        var storeIds = Array.prototype.map.call(
            document.querySelectorAll('.store-check:checked'),
            function (el) { return parseInt(el.value, 10); });
        var productIds = Array.prototype.map.call(
            document.querySelectorAll('.product-check:checked'),
            function (el) { return parseInt(el.value, 10); });

        var payload = {
            title: $('fTitle').value.trim(),
            type: type,
            scope: scope,
            faceValueCents: type === 'DISCOUNT' ? null : toCents($('fFace').value),
            discountBp: type === 'DISCOUNT' ? Math.round(parseFloat($('fDiscount').value) * 1000) : null,
            thresholdCents: type === 'THRESHOLD' ? toCents($('fThreshold').value) : 0,
            startAt: toIso($('fStart').value),
            endAt: toIso($('fEnd').value),
            totalStock: parseInt($('fStock').value, 10),
            perUserLimit: parseInt($('fLimit').value, 10),
            status: 1,
            description: $('fDesc').value.trim(),
            storeIds: scope === 'ALL' ? [] : storeIds,
            productIds: scope === 'PRODUCT' ? productIds : []
        };

        if (!payload.title) throw new Error('请填写券标题');
        if (!payload.startAt || !payload.endAt) throw new Error('请填写开始与结束时间');
        if (scope !== 'ALL' && !storeIds.length) throw new Error('限门店/限商品券至少要选一家门店');
        if (scope === 'PRODUCT' && !productIds.length) throw new Error('限商品券至少要选一个商品');
        return payload;
    }

    function saveCoupon() {
        var payload;
        try {
            payload = collectCoupon();
        } catch (e) {
            toast(e.message, 'error');
            return;
        }
        var editing = state.editing;
        var req = editing
            ? api('/api/admin/coupons/' + editing.id, { method: 'PUT', body: JSON.stringify(payload) })
            : api('/api/admin/coupons', { method: 'POST', body: JSON.stringify(payload) });

        req.then(function () {
            toast(editing ? '已保存' : '已创建', 'success');
            closeModal();
            loadAll();
        }).catch(function (err) { toast(err.message, 'error'); });
    }

    // ---------------------------------------------------------------- 门店/商品表单

    function openStoreForm(store) {
        state.editing = store || null;
        var s = store || { status: 1, city: '广州' };
        $('modalTitle').textContent = store ? '编辑门店 #' + store.id : '新增门店';
        $('modalBody').innerHTML = ''
            + '<div class="form-grid">'
            + '  <div class="field full"><label>门店名称</label>'
            + '    <input id="sName" value="' + esc(s.name || '') + '" placeholder="如：天河公园店"></div>'
            + '  <div class="field"><label>品牌</label><input id="sBrand" value="' + esc(s.brand || '') + '"></div>'
            + '  <div class="field"><label>城市</label><input id="sCity" value="' + esc(s.city || '广州') + '"></div>'
            + '  <div class="field full"><label>详细地址</label>'
            + '    <input id="sAddr" value="' + esc(s.address || '') + '"></div>'
            + '  <div class="field"><label>纬度 lat</label>'
            + '    <input id="sLat" type="number" step="0.0000001" value="' + (s.lat || 23.1245) + '">'
            + '    <span class="hint">北纬为正，广州约 23.12</span></div>'
            + '  <div class="field"><label>经度 lng</label>'
            + '    <input id="sLng" type="number" step="0.0000001" value="' + (s.lng || 113.3615) + '">'
            + '    <span class="hint">东经为正，广州约 113.36</span></div>'
            + '  <div class="field"><label>电话</label><input id="sPhone" value="' + esc(s.phone || '') + '"></div>'
            + '  <div class="field"><label>状态</label><select id="sStatus">'
            + '    <option value="1"' + (s.status === 1 ? ' selected' : '') + '>营业中</option>'
            + '    <option value="0"' + (s.status === 0 ? ' selected' : '') + '>停业</option></select></div>'
            + '</div>';
        $('modal').classList.add('show');
        $('modalSave').onclick = function () {
            var payload = {
                name: $('sName').value.trim(),
                brand: $('sBrand').value.trim(),
                city: $('sCity').value.trim(),
                address: $('sAddr').value.trim(),
                lat: parseFloat($('sLat').value),
                lng: parseFloat($('sLng').value),
                phone: $('sPhone').value.trim(),
                status: parseInt($('sStatus').value, 10)
            };
            if (!payload.name || !payload.address) { toast('名称和地址不能为空', 'error'); return; }
            var req = store
                ? api('/api/admin/stores/' + store.id, { method: 'PUT', body: JSON.stringify(payload) })
                : api('/api/admin/stores', { method: 'POST', body: JSON.stringify(payload) });
            req.then(function () {
                toast('已保存', 'success');
                closeModal();
                loadAll();
            }).catch(function (err) { toast(err.message, 'error'); });
        };
    }

    function openProductForm(product) {
        state.editing = product || null;
        var p = product || { status: 1 };
        $('modalTitle').textContent = product ? '编辑商品 #' + product.id : '新增商品';
        $('modalBody').innerHTML = ''
            + '<div class="form-grid">'
            + '  <div class="field full"><label>商品名称</label>'
            + '    <input id="pName" value="' + esc(p.name || '') + '"></div>'
            + '  <div class="field"><label>SKU</label><input id="pSku" value="' + esc(p.sku || '') + '"></div>'
            + '  <div class="field"><label>售价（元）</label>'
            + '    <input id="pPrice" type="number" step="0.01" min="0" value="'
            + ((p.priceCents || 0) / 100) + '"></div>'
            + '  <div class="field"><label>分类</label><input id="pCat" value="' + esc(p.category || '') + '"></div>'
            + '  <div class="field"><label>状态</label><select id="pStatus">'
            + '    <option value="1"' + (p.status === 1 ? ' selected' : '') + '>上架</option>'
            + '    <option value="0"' + (p.status === 0 ? ' selected' : '') + '>下架</option></select></div>'
            + '</div>';
        $('modal').classList.add('show');
        $('modalSave').onclick = function () {
            var payload = {
                name: $('pName').value.trim(),
                sku: $('pSku').value.trim(),
                priceCents: Math.round(parseFloat($('pPrice').value || 0) * 100),
                category: $('pCat').value.trim(),
                status: parseInt($('pStatus').value, 10)
            };
            if (!payload.name) { toast('商品名称不能为空', 'error'); return; }
            var req = product
                ? api('/api/admin/products/' + product.id, { method: 'PUT', body: JSON.stringify(payload) })
                : api('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });
            req.then(function () {
                toast('已保存', 'success');
                closeModal();
                loadAll();
            }).catch(function (err) { toast(err.message, 'error'); });
        };
    }

    function closeModal() {
        $('modal').classList.remove('show');
        state.editing = null;
    }

    // ---------------------------------------------------------------- 操作分发

    function findById(list, id) {
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].id) === String(id)) return list[i];
        }
        return null;
    }

    function bindEvents() {
        document.querySelectorAll('.side-item').forEach(function (el) {
            el.addEventListener('click', function () {
                document.querySelectorAll('.side-item').forEach(function (n) {
                    n.classList.remove('active');
                });
                el.classList.add('active');
                state.tab = el.getAttribute('data-tab');
                render();
            });
        });

        $('btnCreate').addEventListener('click', function () {
            if (state.tab === 'coupons') openCouponForm(null);
            else if (state.tab === 'stores') openStoreForm(null);
            else openProductForm(null);
        });

        $('tableBody').addEventListener('click', function (e) {
            // 用户页的「查看持券」：带 userId 跳到领取记录并筛选
            var userClaimsBtn = e.target.closest('[data-userclaims]');
            if (userClaimsBtn) {
                reloadClaims(Number(userClaimsBtn.getAttribute('data-userclaims')));
                return;
            }

            var btn = e.target.closest('[data-act]');
            if (!btn) return;
            var id = btn.getAttribute('data-id');
            var act = btn.getAttribute('data-act');

            if (act === 'edit') {
                if (state.tab === 'coupons') openCouponForm(findById(state.coupons, id));
                else if (state.tab === 'stores') openStoreForm(findById(state.stores, id));
                else openProductForm(findById(state.products, id));
                return;
            }

            if (act === 'toggle') {
                var c = findById(state.coupons, id);
                if (!c) return;
                api('/api/admin/coupons/' + id + '/status?status=' + (c.status === 1 ? 0 : 1),
                    { method: 'PATCH' })
                    .then(function () {
                        toast('状态已更新', 'success');
                        loadAll();
                    }).catch(function (err) { toast(err.message, 'error'); });
                return;
            }

            if (act === 'del') {
                if (!confirm('确认删除？此操作不可撤销。')) return;
                var path = state.tab === 'coupons' ? '/api/admin/coupons/'
                    : state.tab === 'stores' ? '/api/admin/stores/' : '/api/admin/products/';
                api(path + id, { method: 'DELETE' })
                    .then(function () {
                        toast('已删除', 'success');
                        loadAll();
                    }).catch(function (err) { toast(err.message, 'error'); });
            }
        });

        $('btnToken').addEventListener('click', function () {
            var v = $('tokenInput').value.trim();
            if (!v) { toast('请输入管理令牌', 'error'); return; }
            token = v;
            sessionStorage.setItem(TOKEN_KEY, v);
            loadAll().then(function () { toast('已连接', 'success'); });
        });

        $('tokenInput').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') $('btnToken').click();
        });

        $('modalClose').addEventListener('click', closeModal);
        $('modalCancel').addEventListener('click', closeModal);
        $('modal').addEventListener('click', function (e) {
            if (e.target === $('modal')) closeModal();
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') closeModal();
        });
    }

    // ---------------------------------------------------------------- 登录

    /** 通过登录门，进入后台 */
    function enterAdmin() {
        $('loginMask').classList.add('hide');
        $('tokenInput').value = token;
        loadAll();
    }

    /**
     * 登录表单。
     *
     * 【为什么还要向后端验证】前端虽然预填了账号密码，但真正的凭据校验必须在服务端做，
     * 否则改一下 localStorage 就能绕过。这里调 /api/admin/login，由后端比对配置里的账号密码，
     * 校验通过才下发令牌；后续所有管理接口仍然靠这个令牌鉴权。
     */
    function bindLogin() {
        $('loginForm').addEventListener('submit', function (e) {
            e.preventDefault();
            var btn = $('loginBtn');
            btn.disabled = true;
            btn.textContent = '登录中…';

            fetch('/api/admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: $('loginUser').value.trim(),
                    password: $('loginPass').value
                })
            }).then(function (res) {
                return res.json().catch(function () {
                    return { code: -1, message: '响应解析失败' };
                }).then(function (body) {
                    if (!res.ok || body.code !== 0) {
                        throw new Error(body.message || ('登录失败（HTTP ' + res.status + '）'));
                    }
                    return body.data;
                });
            }).then(function (data) {
                token = data.token;
                sessionStorage.setItem(TOKEN_KEY, token);
                sessionStorage.setItem('lbs_admin_logged', '1');
                btn.disabled = false;
                btn.textContent = '登 录';
                enterAdmin();
                toast('登录成功，欢迎 ' + (data.username || 'admin'), 'success');
            }).catch(function (err) {
                btn.disabled = false;
                btn.textContent = '登 录';
                toast(err.message, 'error');
                $('loginPass').select();
            });
        });
    }

    // ---------------------------------------------------------------- 启动

    bindEvents();
    bindLogin();

    // 【为什么每次都显示登录门】之前用 sessionStorage 记住登录态，结果刷新页面就直接进后台，
    // 看起来像「绕过了登录」。演示场景下宁可多一次点击，也要保证「进后台 = 必须登录」这个语义成立。
    $('tokenInput').value = token;
    sessionStorage.removeItem('lbs_admin_logged');
})();
