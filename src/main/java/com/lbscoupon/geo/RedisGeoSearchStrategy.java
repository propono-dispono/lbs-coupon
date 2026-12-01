package com.lbscoupon.geo;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.domain.mapper.StoreMapper;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.geo.Distance;
import org.springframework.data.geo.GeoResult;
import org.springframework.data.geo.GeoResults;
import org.springframework.data.geo.Metrics;
import org.springframework.data.geo.Point;
import org.springframework.data.redis.connection.RedisGeoCommands;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.domain.geo.GeoReference;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Redis 策略：门店坐标放进 GEO 索引，查询走 {@code GEOSEARCH}。
 *
 * <p>【为什么这是生产解法】</p>
 * <ul>
 *   <li>Redis GEO 底层是 GeoHash（把二维坐标编码成一维 52 位整数）+ 跳表，
 *       半径查询是 O(log N)，而不是全表算三角函数；</li>
 *   <li>{@code WITHDIST} 直接把距离带回来，且天然支持 {@code ASC} 排序，
 *       省掉应用层的排序开销；</li>
 *   <li>门店坐标变更时只需 {@code GEOADD} 一次，不用重建任何索引表。</li>
 * </ul>
 *
 * <p>【怎么启用】启动加参数 {@code --app.geo.mode=redis}，
 * 并保证 Redis 可连（默认 127.0.0.1:6379）。默认不启用，因为作业要求本地零安装。</p>
 */
@Component
@ConditionalOnProperty(name = "app.geo.mode", havingValue = "redis")
@RequiredArgsConstructor
public class RedisGeoSearchStrategy implements GeoSearchStrategy, GeoIndexSync, ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(RedisGeoSearchStrategy.class);

    /** 门店位置索引的 key，member 是 storeId，score 是 GeoHash 编码后的坐标 */
    public static final String GEO_KEY = "lbs:store:geo";

    /** 单次查询上限，防止前端传超大半径把整库拉出来 */
    private static final int MAX_RESULTS = 200;

    private final StringRedisTemplate redis;
    private final StoreMapper storeMapper;

    /**
     * 启动时把数据库里的门店坐标全量同步到 Redis。
     *
     * <p>【为什么每次启动都全量重建】门店数量是万级以内，一次 GEOADD 批量写入几十毫秒；
     * 相比之下「增量同步」需要额外的 binlog/消息队列保证一致性，对本场景是过度设计。
     * 数据量真的上来了，再换成「启动全量 + 变更时增量」的混合策略。</p>
     */
    @Override
    public void run(ApplicationArguments args) {
        try {
            List<Store> stores = storeMapper.selectList(
                    new LambdaQueryWrapper<Store>().eq(Store::getStatus, 1));
            syncAll(stores);
        } catch (Exception ex) {
            // Redis 不可用不应该让服务起不来——降级成空索引，接口会返回空列表而不是 500
            log.error("Redis GEO 索引初始化失败，附近查询将返回空结果：{}", ex.getMessage());
        }
    }

    @Override
    public List<NearbyStore> search(double lat, double lng, double radiusKm) {
        try {
            /*
             * 用 var 避开 GeoLocation 泛型路径的版本差异：
             * Spring Data Redis 3.x 里 GeoOperations.search 的返回签名是
             * GeoResults<GeoLocation<M>>，但 GeoLocation 所属包在不同小版本间调整过，
             * 显式写全限定类型容易在升级时编译不过，交给编译器推断更稳。
             */
            var results = redis.opsForGeo().search(
                    GEO_KEY,
                    GeoReference.fromCoordinate(lng, lat),
                    new Distance(radiusKm, Metrics.KILOMETERS),
                    RedisGeoCommands.GeoSearchCommandArgs.newGeoSearchArgs()
                            .includeDistance()
                            .sortAscending()
                            .limit(MAX_RESULTS)
            );

            if (results == null || results.getContent() == null) {
                return List.of();
            }

            List<NearbyStore> list = new ArrayList<>();
            for (var item : results) {
                var location = item.getContent();
                if (location == null || location.getName() == null) {
                    continue;
                }
                // getDistance 的单位取决于查询时传入的 Metrics，这里传的是 KILOMETERS
                double meters = item.getDistance() == null
                        ? 0
                        : item.getDistance().getValue() * 1000;
                list.add(new NearbyStore(Long.valueOf(location.getName()), meters));
            }
            return list;
        } catch (NumberFormatException ex) {
            log.error("Redis GEO 索引里出现了非数字 member，请检查同步逻辑：{}", ex.getMessage());
            return List.of();
        } catch (Exception ex) {
            log.error("Redis GEO 查询失败：{}", ex.getMessage());
            return List.of();
        }
    }

    @Override
    public String mode() {
        return "redis";
    }

    @Override
    public void syncStore(Store store) {
        redis.opsForGeo().add(GEO_KEY,
                new Point(store.getLng(), store.getLat()),
                String.valueOf(store.getId()));
    }

    @Override
    public void removeStore(Long storeId) {
        redis.opsForGeo().remove(GEO_KEY, String.valueOf(storeId));
    }

    @Override
    public void syncAll(List<Store> stores) {
        if (stores == null || stores.isEmpty()) {
            return;
        }
        Map<String, Point> points = new HashMap<>();
        for (Store s : stores) {
            if (s.getLng() == null || s.getLat() == null) continue;
            points.put(String.valueOf(s.getId()), new Point(s.getLng(), s.getLat()));
        }
        if (points.isEmpty()) {
            return;
        }
        redis.opsForGeo().add(GEO_KEY, points);
        log.info("Redis GEO 索引同步完成：{} 家门店 -> {}", points.size(), GEO_KEY);
    }
}
