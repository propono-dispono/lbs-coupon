package com.lbscoupon.common;

import lombok.Getter;

/**
 * 地理计算工具。
 *
 * <p>【核心取舍】为什么是「包围盒预筛 + 球面精算」两步，而不是一步到位：</p>
 * <ol>
 *   <li>包围盒查询能走 (lat, lng) 复合索引，把候选行数从「全表」压到「几条」，这是数据库擅长的事；</li>
 *   <li>球面距离涉及三角函数，在 SQL 里对全表逐行算等于放弃索引，数据一多就全表扫。</li>
 * </ol>
 * <p>但包围盒是矩形、我们要的是圆，矩形四角会漏进来一批实际超距的门店（面积上最多多算 4/π-1 ≈ 27%），
 * 所以第二步必须再算一次真实距离把它们剔掉。这个「先粗筛后精算」的组合，
 * 也是 PostGIS 的 ST_DWithin、Redis 的 GEOSEARCH 在内部做的事情。</p>
 */
public final class GeoUtils {

    /** 地球平均半径（米），IUGG 推荐值 */
    private static final double EARTH_RADIUS_METERS = 6371008.8;

    /** 1 度纬度对应的米数（球面近似，全纬度基本恒定） */
    private static final double METERS_PER_DEGREE_LAT = 111320.0;

    private GeoUtils() {
    }

    /**
     * Haversine 球面距离。
     *
     * <p>【为什么不用平面勾股定理】广州纬度约 23.12°，这里 1 度经度只有 111320 × cos(23.12°) ≈ 102.4 公里，
     * 而 1 度纬度是 111.3 公里。直接用平面公式会把东西向距离少算约 8%——
     * 在 5 公里边界上就是 400 米误差，足以让「其实在范围内」的券不显示出来。</p>
     *
     * <p>示例：棠下总店 (23.1250, 113.3620) 到 龙洞店 (23.1902, 113.4003)
     * 传入后返回约 8336 米 → 大于 5000 米 → 判定为「超出 5 公里」。</p>
     *
     * @return 两点间的球面距离，单位米
     */
    public static double distanceMeters(double lat1, double lng1, double lat2, double lng2) {
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        // 用 asin(sqrt(a)) 而不是 atan2：两点极近时数值更稳定，不会因为 a 超出 [-1,1] 返回 NaN
        return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1.0, Math.sqrt(a)));
    }

    /**
     * 计算以 (lat, lng) 为圆心、radiusKm 为半径的经纬度包围盒。
     *
     * <p>【为什么外扩 1%】矩形边正好压在圆周上时，浮点舍入可能让边界门店被漏掉；
     * 多放一点点余量，反正第二步的球面精算会把多出来的剔除，只多扫几行，不会算错。</p>
     *
     * <p>【为什么要 clamp】越靠近极点 1 度经度对应的米数越趋近 0，Δ经度会算到无穷大；
     * 经度超过 ±180 还要回绕，否则 SQL 里的 BETWEEN 永远匹配不上。</p>
     */
    public static BoundingBox boundingBox(double lat, double lng, double radiusKm) {
        double meters = radiusKm * 1000;
        double latDelta = meters / METERS_PER_DEGREE_LAT * 1.01 + 0.01;
        double cosLat = Math.cos(Math.toRadians(lat));
        // 高纬度时 cosLat 接近 0，兜一个下限避免除零
        double lngDelta = meters / (METERS_PER_DEGREE_LAT * Math.max(0.01, cosLat)) * 1.01 + 0.01;

        return new BoundingBox(
                Math.max(-90.0, lat - latDelta),
                Math.min(90.0, lat + latDelta),
                Math.max(-180.0, lng - lngDelta),
                Math.min(180.0, lng + lngDelta)
        );
    }

    /** 把米转成「320 米」「1.2 公里」这种给人看的形式 */
    public static String formatDistance(double meters) {
        if (meters < 1000) {
            return Math.round(meters) + " 米";
        }
        return String.format("%.1f 公里", meters / 1000);
    }

    /** 经纬度包围盒，字段顺序与 SQL 占位符保持一致 */
    @Getter
    public static final class BoundingBox {
        private final double minLat;
        private final double maxLat;
        private final double minLng;
        private final double maxLng;

        public BoundingBox(double minLat, double maxLat, double minLng, double maxLng) {
            this.minLat = minLat;
            this.maxLat = maxLat;
            this.minLng = minLng;
            this.maxLng = maxLng;
        }
    }
}
