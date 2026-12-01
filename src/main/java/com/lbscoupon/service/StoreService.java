package com.lbscoupon.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.common.GeoUtils;
import com.lbscoupon.config.AppProperties;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.domain.mapper.StoreMapper;
import com.lbscoupon.dto.response.StoreDistanceVO;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.List;

/**
 * 门店检索。LBS 的两步法就落在这里。
 */
@Service
@RequiredArgsConstructor
public class StoreService {

    private static final Logger log = LoggerFactory.getLogger(StoreService.class);

    private final StoreMapper storeMapper;
    private final AppProperties appProperties;

    /**
     * 查询半径内的门店，按距离升序。
     *
     * <p>【执行过程，以棠下 (23.1245, 113.3615)、半径 5km 为例】</p>
     * <ol>
     *   <li>算出包围盒：纬度 [23.0791, 23.1699]、经度 [113.3134, 113.4096]；</li>
     *   <li>SQL 用 BETWEEN 命中 (lat,lng) 索引，只捞出落在这个矩形里的门店；</li>
     *   <li>逐家算 Haversine 距离，把矩形四角那些「直线超出 5km」的剔掉——
     *       这一步不能省，矩形面积比内切圆大 27%，不筛就会多出几家实际很远的店；</li>
     *   <li>按距离升序返回，最近的排第一。</li>
     * </ol>
     */
    public List<StoreDistanceVO> findNearby(double lat, double lng, Double radiusKm) {
        double radius = normalizeRadius(radiusKm);
        GeoUtils.BoundingBox box = GeoUtils.boundingBox(lat, lng, radius);

        List<Store> candidates = storeMapper.selectInBoundingBox(
                box.getMinLat(), box.getMaxLat(), box.getMinLng(), box.getMaxLng());

        double radiusMeters = radius * 1000;
        List<StoreDistanceVO> result = candidates.stream()
                .map(store -> {
                    double distance = GeoUtils.distanceMeters(lat, lng, store.getLat(), store.getLng());
                    return new StoreDistanceVO(store.getId(), store.getName(), store.getAddress(),
                            store.getLat(), store.getLng(), distance, GeoUtils.formatDistance(distance));
                })
                // 球面精算：包围盒里多捞进来的超距门店在这里剔除
                .filter(vo -> vo.getDistanceMeters() <= radiusMeters)
                .sorted(Comparator.comparingDouble(StoreDistanceVO::getDistanceMeters))
                .toList();

        log.debug("LBS 查询 中心=({},{}) 半径={}km 候选={} 命中={}", lat, lng, radius,
                candidates.size(), result.size());
        return result;
    }

    /**
     * 半径归一化：不传用默认值，传超了按上限截断。
     *
     * <p>【为什么必须截断】前端传 radiusKm=99999 就能一次性把全库门店拉出来，
     * 既是性能问题也是信息泄露。参数边界必须由服务端说了算。</p>
     */
    public double normalizeRadius(Double radiusKm) {
        if (radiusKm == null || radiusKm <= 0) {
            return appProperties.getDefaultRadiusKm();
        }
        return Math.min(radiusKm, appProperties.getMaxRadiusKm());
    }

    /**
     * 按关键词搜索门店（名称 / 地址 / 城市任一命中）。
     *
     * <p>【为什么不用地图厂商的 POI 搜索】接入高德/腾讯的输入提示 API 需要申请 Key，
     * 而这份作业的定位场景是「找到一家有券的门店」，门店数据本来就在我们自己的库里。
     * 直接在本地做模糊匹配零依赖、零延迟，也不会因为 Key 失效或配额用尽而演示失败。</p>
     *
     * <p>示例：关键词「大学城」→ 命中「广工大学城店」「大学城北店」「大学城南店」；
     * 关键词「天河」→ 命中所有地址含「天河区」的门店。</p>
     */
    public List<StoreDistanceVO> search(String keyword) {
        if (keyword == null || keyword.trim().isEmpty()) {
            return List.of();
        }
        String kw = keyword.trim();
        // like 走 MyBatis 的预编译参数，不存在拼接注入
        List<Store> matched = storeMapper.selectList(new LambdaQueryWrapper<Store>()
                .eq(Store::getStatus, 1)
                .and(w -> w.like(Store::getName, kw)
                        .or().like(Store::getAddress, kw)
                        .or().like(Store::getCity, kw))
                .orderByAsc(Store::getId)
                .last("LIMIT 20"));

        return matched.stream()
                .map(s -> new StoreDistanceVO(s.getId(), s.getName(), s.getAddress(),
                        s.getLat(), s.getLng(), null, null))
                .toList();
    }

    /**
     * 按 id 批量查门店，不带距离（用于「券详情不带定位」和「我的券」）。
     *
     * <p>距离字段留 null，前端就不显示「距你多远」——因为确实不知道用户在哪，
     * 编一个假距离比不显示更糟。</p>
     */
    public List<StoreDistanceVO> findByIds(java.util.Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return storeMapper.selectBatchIds(ids).stream()
                .map(s -> new StoreDistanceVO(s.getId(), s.getName(), s.getAddress(),
                        s.getLat(), s.getLng(), null, null))
                .toList();
    }
}
