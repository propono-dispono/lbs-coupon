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

    /**
     * 批量查多张券的商品关联，一次 IN 查询拿全。
     *
     * <p>【为什么单独加这个方法】持券记录列表要同时展示很多张券的商品，
     * 如果按 couponId 逐个查，300 条记录会产生上百次往返。
     * 这里一次 IN 取回，上限是「1 次」，不随记录数增长。</p>
     */
    @Select("""
            <script>
            SELECT coupon_id, product_id FROM coupon_product WHERE coupon_id IN
            <foreach collection="couponIds" item="id" open="(" separator="," close=")">#{id}</foreach>
            </script>
            """)
    List<com.lbscoupon.domain.CouponProductRel> selectByCouponIds(@Param("couponIds") Collection<Long> couponIds);
}
