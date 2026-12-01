package com.lbscoupon.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.common.GeoUtils;
import com.lbscoupon.config.AppProperties;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.domain.mapper.StoreMapper;
import com.lbscoupon.dto.response.StoreDistanceVO;
import com.lbscoupon.geo.GeoSearchStrategy;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 门店检索。
 *
 * <p>距离筛选本身交给 {@link GeoSearchStrategy}：
 * 默认走内存策略（查库 + 球面精算），切到 redis 模式则走 GEOSEARCH。
 * 这个类只负责「拿到 id 与距离之后，把门店详情补齐、把营业状态算出来」。</p>
 */
@Service
@RequiredArgsConstructor
public class StoreService {

    private static final Logger log = LoggerFactory.getLogger(StoreService.class);

    private final StoreMapper storeMapper;
    private final AppProperties appProperties;
    private final GeoSearchStrategy geoStrategy;

    /**
     * 查询半径内的门店，按距离升序。
     *
     * <p>【调用链】{@code GeoSearchStrategy.search} 只返回「门店 id + 距离」，
     * 这里再用一次 {@code selectBatchIds} 把详情补齐——固定 1 次 SQL，
     * 不是每家门店查一次。无论用内存策略还是 Redis 策略，这个上层逻辑都一样。</p>
     */
    public List<StoreDistanceVO> findNearby(double lat, double lng, Double radiusKm) {
        double radius = normalizeRadius(radiusKm);

        List<GeoSearchStrategy.NearbyStore> nearby = geoStrategy.search(lat, lng, radius);
        if (nearby.isEmpty()) {
            return List.of();
        }

        // 一次 IN 查询补齐门店详情
        List<Long> ids = nearby.stream().map(GeoSearchStrategy.NearbyStore::storeId).toList();
        Map<Long, Store> storeMap = storeMapper.selectBatchIds(ids).stream()
                .collect(Collectors.toMap(Store::getId, Function.identity(), (a, b) -> a));

        List<StoreDistanceVO> result = new ArrayList<>(nearby.size());
        for (GeoSearchStrategy.NearbyStore n : nearby) {
            Store s = storeMap.get(n.storeId());
            // Redis 索引里可能残留已删除的门店，跳过而不是报错
            if (s == null) {
                continue;
            }
            result.add(toVO(s, n.distanceMeters()));
        }

        log.debug("LBS 查询 中心=({},{}) 半径={}km 策略={} 命中={}",
                lat, lng, radius, geoStrategy.mode(), result.size());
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
     * <p>只做本地模糊匹配，不调地图厂商的 POI 接口：门店本来就在自己库里，
     * 零依赖、零延迟，也不会因为 Key 失效导致搜索不可用。</p>
     */
    public List<StoreDistanceVO> search(String keyword) {
        if (keyword == null || keyword.trim().isEmpty()) {
            return List.of();
        }
        String kw = keyword.trim();
        List<Store> matched = storeMapper.selectList(new LambdaQueryWrapper<Store>()
                .eq(Store::getStatus, 1)
                .and(w -> w.like(Store::getName, kw)
                        .or().like(Store::getAddress, kw)
                        .or().like(Store::getCity, kw))
                .orderByAsc(Store::getId)
                .last("LIMIT 20"));

        return matched.stream().map(s -> toVO(s, null)).toList();
    }

    /**
     * 按 id 批量查门店，不带距离（用于「券详情不带定位」和「我的券」）。
     */
    public List<StoreDistanceVO> findByIds(java.util.Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return storeMapper.selectBatchIds(ids).stream()
                .map(s -> toVO(s, null))
                .toList();
    }

    /** 门店详情（单店），管理端与消费者端共用 */
    public StoreDistanceVO findOne(Long id, Double lat, Double lng) {
        Store s = storeMapper.selectById(id);
        if (s == null) {
            return null;
        }
        Double distance = (lat != null && lng != null)
                ? GeoUtils.distanceMeters(lat, lng, s.getLat(), s.getLng())
                : null;
        return toVO(s, distance);
    }

    /**
     * 实体转 VO，统一补齐营业时间与营业状态。
     *
     * <p>【为什么把「是否营业中」算在服务端】前端算也行，但那样每个端（H5/小程序/App）
     * 都要各写一遍时间段解析，还容易因为时区不同而错。放服务端只写一次。</p>
     */
    private StoreDistanceVO toVO(Store s, Double distanceMeters) {
        StoreDistanceVO vo = new StoreDistanceVO();
        vo.setId(s.getId());
        vo.setName(s.getName());
        vo.setAddress(s.getAddress());
        vo.setLat(s.getLat());
        vo.setLng(s.getLng());
        vo.setPhone(s.getPhone());
        vo.setBusinessHours(s.getBusinessHours());
        vo.setOpenNow(isOpenNow(s.getBusinessHours()));
        vo.setIntro(s.getIntro());
        vo.setDistanceMeters(distanceMeters);
        vo.setDistanceText(distanceMeters == null ? null : GeoUtils.formatDistance(distanceMeters));
        return vo;
    }

    /**
     * 判断此刻是否在营业时间内。
     *
     * <p>支持两种写法："07:00-22:00"（当日）与 "22:00-02:00"（跨天）。
     * 跨天的情况不能只比较 {@code now >= open && now <= close}，那样深夜会误判成打烊。</p>
     */
    static boolean isOpenNow(String businessHours) {
        if (businessHours == null || businessHours.isBlank()) {
            return true; // 没配置就当作全天营业，不阻塞用户
        }
        try {
            String[] parts = businessHours.trim().split("-");
            if (parts.length != 2) {
                return true;
            }
            LocalTime open = LocalTime.parse(parts[0].trim());
            LocalTime close = LocalTime.parse(parts[1].trim());
            LocalTime now = LocalTime.now();

            if (!close.isBefore(open)) {
                return !now.isBefore(open) && !now.isAfter(close);
            }
            // 跨天：如 22:00-02:00，现在只要 >= 22:00 或 <= 02:00 都算营业
            return !now.isBefore(open) || !now.isAfter(close);
        } catch (Exception ex) {
            return true;
        }
    }
}
