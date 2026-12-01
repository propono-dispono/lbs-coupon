package com.lbscoupon.geo;

import com.lbscoupon.common.GeoUtils;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.domain.mapper.StoreMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.List;

/**
 * 内存策略：数据库包围盒预筛 + 应用层球面精算。
 *
 * <p>这是默认实现，也是「零依赖可运行」的关键——不需要任何外部服务。</p>
 *
 * <p>【执行两步走】</p>
 * <ol>
 *   <li>用经纬度区间（外接矩形）走 (lat, lng) 复合索引，把候选集从全表压到几行；</li>
 *   <li>逐条算 Haversine，把矩形四角那些实际超距的剔掉，再按距离升序排。</li>
 * </ol>
 * <p>只做第一步会把矩形对角线的店算进来（面积比内切圆大 27%）；只做第二步则放弃索引、全表扫三角函数。</p>
 */
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.geo.mode", havingValue = "memory", matchIfMissing = true)
public class MemoryGeoSearchStrategy implements GeoSearchStrategy {

    private final StoreMapper storeMapper;

    @Override
    public List<NearbyStore> search(double lat, double lng, double radiusKm) {
        GeoUtils.BoundingBox box = GeoUtils.boundingBox(lat, lng, radiusKm);

        List<Store> candidates = storeMapper.selectInBoundingBox(
                box.getMinLat(), box.getMaxLat(), box.getMinLng(), box.getMaxLng());

        double radiusMeters = radiusKm * 1000;

        return candidates.stream()
                .map(s -> new NearbyStore(s.getId(),
                        GeoUtils.distanceMeters(lat, lng, s.getLat(), s.getLng())))
                .filter(n -> n.distanceMeters() <= radiusMeters)
                .sorted(Comparator.comparingDouble(NearbyStore::distanceMeters))
                .toList();
    }

    @Override
    public String mode() {
        return "memory";
    }
}
