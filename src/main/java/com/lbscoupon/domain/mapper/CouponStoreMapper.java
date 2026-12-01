package com.lbscoupon.domain.mapper;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.Collection;
import java.util.List;

/**
 * 券-门店关联表。没有对应实体类，因为它的全部意义就是「两个 id 的关系」，
 * 建一个实体反而多一层无用的对象。
 */
public interface CouponStoreMapper {

    /**
     * 给定一批附近门店，反查它们关联的券。
     *
     * <p>【为什么是「门店 → 券」而不是「券 → 门店」】LBS 查询的入口是「我附近有哪些店」，
     * 拿这批店去反查券，才能保证「券的可用门店里至少有一家在我附近」。
     * 这个方向也正好命中 idx_cs_store (store_id, coupon_id) 索引。</p>
     */
    @Select("""
            <script>
            SELECT DISTINCT coupon_id FROM coupon_store
             WHERE store_id IN
             <foreach collection="storeIds" item="id" open="(" separator="," close=")">#{id}</foreach>
            </script>
            """)
    List<Long> selectCouponIdsByStoreIds(@Param("storeIds") Collection<Long> storeIds);

    /** 查某张券绑定了哪些门店，券详情页要展示「可用门店」列表 */
    @Select("SELECT store_id FROM coupon_store WHERE coupon_id = #{couponId}")
    List<Long> selectStoreIdsByCouponId(@Param("couponId") Long couponId);

    @Delete("DELETE FROM coupon_store WHERE coupon_id = #{couponId}")
    int deleteByCouponId(@Param("couponId") Long couponId);

    /** 批量绑定，管理端保存券的门店范围时整体覆盖 */
    @Insert("""
            <script>
            INSERT INTO coupon_store (coupon_id, store_id) VALUES
            <foreach collection="storeIds" item="id" separator=",">(#{couponId}, #{id})</foreach>
            </script>
            """)
    int insertBatch(@Param("couponId") Long couponId, @Param("storeIds") Collection<Long> storeIds);

    /** 用券筛选门店时，某张券被多少家店绑定 */
    @Select("SELECT COUNT(*) FROM coupon_store WHERE coupon_id = #{couponId}")
    int countByCouponId(@Param("couponId") Long couponId);

    /**
     * 一次性查出多张券的门店关联。
     *
     * <p>【为什么要「一次性」】如果按券逐张查，10 张券就是 10 次数据库往返（典型的 N+1）。
     * 一次 IN 查询取回来在内存里分组，往返固定为 1 次，且不随券的数量增长。</p>
     */
    @Select("""
            <script>
            SELECT coupon_id, store_id FROM coupon_store
             WHERE coupon_id IN
             <foreach collection="couponIds" item="id" open="(" separator="," close=")">#{id}</foreach>
            </script>
            """)
    List<com.lbscoupon.domain.CouponStoreRel> selectByCouponIds(@Param("couponIds") Collection<Long> couponIds);
}
