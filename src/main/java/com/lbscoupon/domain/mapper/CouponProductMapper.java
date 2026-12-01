package com.lbscoupon.domain.mapper;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.Collection;
import java.util.List;

/**
 * 券-商品关联表。结构与 CouponStoreMapper 对称。
 */
public interface CouponProductMapper {

    @Select("SELECT product_id FROM coupon_product WHERE coupon_id = #{couponId}")
    List<Long> selectProductIdsByCouponId(@Param("couponId") Long couponId);

    @Delete("DELETE FROM coupon_product WHERE coupon_id = #{couponId}")
    int deleteByCouponId(@Param("couponId") Long couponId);

    @Insert("""
            <script>
            INSERT INTO coupon_product (coupon_id, product_id) VALUES
            <foreach collection="productIds" item="id" separator=",">(#{couponId}, #{id})</foreach>
            </script>
            """)
    int insertBatch(@Param("couponId") Long couponId, @Param("productIds") Collection<Long> productIds);

    @Select("SELECT COUNT(*) FROM coupon_product WHERE coupon_id = #{couponId}")
    int countByCouponId(@Param("couponId") Long couponId);
}
