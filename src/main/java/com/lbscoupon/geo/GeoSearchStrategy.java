package com.lbscoupon.geo;

import java.util.List;

/**
 * 距离筛选策略。
 *
 * <p>【为什么抽成接口】「查 5 公里内的门店」这件事有两种正确解法，取舍在于部署条件：</p>
 * <ul>
 *   <li><b>memory</b>：应用层查库 + 球面距离计算。零依赖，面试官双击就能跑，适合演示与中小数据量。</li>
 *   <li><b>redis</b>：Redis GEO 的 {@code GEOSEARCH BYRADIUS}。底层 GeoHash + 跳表，
 *       O(log N) 且自带距离排序，是门店上了十万级之后的正确做法。</li>
 * </ul>
 * <p>用策略模式 + 配置切换，既守住「本地可运行」这条底线，又能展示生产环境的解法。</p>
 */
public interface GeoSearchStrategy {

    /**
     * 查半径内的门店，按距离升序返回。
     *
     * <p>只返回「门店 id + 距离」，门店的详细信息由上层批量补齐——
     * 这样 Redis 实现不需要再查库拿坐标，避免多一次全表扫描。</p>
     *
     * @param lat      圆心的纬度
     * @param lng      圆心的经度
     * @param radiusKm 半径（公里）
     */
    List<NearbyStore> search(double lat, double lng, double radiusKm);

    /** 当前使用的策略名，用于日志与健康检查 */
    String mode();

    /**
     * 距离查询结果：门店 id + 与圆心的距离（米）。
     *
     * @param storeId        门店 id
     * @param distanceMeters 球面距离，单位米
     */
    record NearbyStore(Long storeId, double distanceMeters) {
    }
}
