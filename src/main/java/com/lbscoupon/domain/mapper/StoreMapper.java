package com.lbscoupon.domain.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.lbscoupon.domain.entity.Store;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

public interface StoreMapper extends BaseMapper<Store> {

    /**
     * 包围盒预筛：先按经纬度区间把候选门店圈出来。
     *
     * <p>【为什么不用一条 SQL 直接算距离】距离涉及三角函数，写在 WHERE 里就没法用 (lat,lng) 索引，
     * 数据库只能对全表逐行算，门店一多就慢到不可用。先用 BETWEEN 走索引缩小到几行，
     * 再在 Java 里算精确距离，是「索引能用上」和「结果准确」同时满足的做法。</p>
     *
     * <p>示例：圆心 (23.1245, 113.3615)、半径 5km，算出的包围盒约为
     * 纬度 [23.0791, 23.1699]、经度 [113.3134, 113.4096]，
     * 落在里面的有 6 家店（其中珠江新城 3.99km 在圈内、龙洞 8.34km 的坐标不在盒内被直接排除）。</p>
     */
    @Select("""
            SELECT * FROM store
             WHERE status = 1
               AND lat BETWEEN #{minLat} AND #{maxLat}
               AND lng BETWEEN #{minLng} AND #{maxLng}
            """)
    List<Store> selectInBoundingBox(@Param("minLat") double minLat,
                                    @Param("maxLat") double maxLat,
                                    @Param("minLng") double minLng,
                                    @Param("maxLng") double maxLng);
}
