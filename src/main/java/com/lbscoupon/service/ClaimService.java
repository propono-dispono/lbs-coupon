package com.lbscoupon.service;

import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.ErrorCode;
import com.lbscoupon.domain.entity.AppUser;
import com.lbscoupon.domain.entity.Coupon;
import com.lbscoupon.domain.entity.CouponClaim;
import com.lbscoupon.domain.enums.CouponScope;
import com.lbscoupon.domain.mapper.AppUserMapper;
import com.lbscoupon.domain.mapper.CouponClaimMapper;
import com.lbscoupon.domain.mapper.CouponMapper;
import com.lbscoupon.domain.mapper.CouponStoreMapper;
import com.lbscoupon.dto.response.ClaimResultVO;
import com.lbscoupon.dto.response.StoreDistanceVO;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 领券服务。
 */
@Service
@RequiredArgsConstructor
public class ClaimService {

    private static final Logger log = LoggerFactory.getLogger(ClaimService.class);

    private final CouponMapper couponMapper;
    private final CouponClaimMapper couponClaimMapper;
    private final CouponStoreMapper couponStoreMapper;
    private final AppUserMapper appUserMapper;
    private final StoreService storeService;

    /**
     * 领取优惠券。
     *
     * <p>【校验顺序是刻意安排的：越便宜的检查越靠前】
     * 券是否存在（1 次主键查询）→ 状态与有效期（纯内存判断）→ 限领（1 次 count）
     * → 距离（1 次 LBS 查询）→ 扣库存（1 次带条件的 UPDATE）。
     * 把最贵的 LBS 查询放在前面几步都通过之后，没人能靠刷接口来消耗你的空间查询。</p>
     *
     * <p>【并发怎么保证不超发】关键在于扣库存那一条 SQL：
     * {@code UPDATE ... SET claimed_count = claimed_count + 1 WHERE claimed_count < total_stock}。
     * 判断与自增在同一条语句里完成，由数据库的行锁保证原子性，返回值 0 就代表没抢到。
     * 这和我在 Verdure 项目里做秒杀用的是同一个思路——不依赖先查后改。</p>
     *
     * <p>【限领的保证强度，要说实话】每人限领是通过「事务内 count 校验」实现的，
     * 同一用户并发双击的极端情况下，两个请求可能同时通过校验。
     * 默认场景（每人 1 张）下问题不大，因为真实系统还会在
     * (coupon_id, user_id) 上建唯一索引做最后一道闸门；
     * 若要支持「每人 N 张」又要求严格幂等，正确做法是按 userId 加分布式锁，
     * 我在设计文档里写了这个取舍。</p>
     *
     * @param lat 可为 null：用户拒绝定位授权时，跳过距离校验（但前端本来也看不到券）
     */
    @Transactional(rollbackFor = Exception.class)
    public ClaimResultVO claim(Long couponId, Long userId, Double lat, Double lng) {
        // 1. 券存在性
        Coupon coupon = couponMapper.selectById(couponId);
        if (coupon == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "优惠券不存在");
        }

        // 2. 用户存在性（演示系统没有登录态，只能靠 userId 传参）
        AppUser user = appUserMapper.selectById(userId);
        if (user == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "用户不存在");
        }

        // 3. 上架状态
        if (coupon.getStatus() == null || coupon.getStatus() != 1) {
            throw new BusinessException(ErrorCode.COUPON_OFFLINE);
        }

        // 4. 有效期
        LocalDateTime now = LocalDateTime.now();
        if (now.isBefore(coupon.getStartAt())) {
            throw new BusinessException(ErrorCode.COUPON_EXPIRED, "该券还未开始发放");
        }
        if (now.isAfter(coupon.getEndAt())) {
            throw new BusinessException(ErrorCode.COUPON_EXPIRED, "该券已过期");
        }

        // 5. 限领：这一步同时起到幂等作用，重复点击第二次就会在这里被拦住
        int alreadyClaimed = couponClaimMapper.countByCouponAndUser(couponId, userId);
        if (alreadyClaimed >= coupon.getPerUserLimit()) {
            throw new BusinessException(ErrorCode.CLAIM_LIMIT,
                    "该券每人限领 " + coupon.getPerUserLimit() + " 张，您已领取 " + alreadyClaimed + " 张");
        }

        // 6. 距离校验：带了坐标就必须真的在可用门店附近，否则等于绕过了 LBS
        StoreDistanceVO nearestStore = null;
        if (lat != null && lng != null) {
            nearestStore = findNearestUsableStore(coupon, lat, lng);
            if (nearestStore == null) {
                throw new BusinessException(ErrorCode.OUT_OF_RANGE);
            }
        }

        // 7. 原子扣库存
        int affected = couponMapper.increaseClaimedCount(couponId);
        if (affected == 0) {
            throw new BusinessException(ErrorCode.STOCK_EMPTY);
        }

        // 8. 写领取流水
        CouponClaim claim = new CouponClaim();
        claim.setCouponId(couponId);
        claim.setUserId(userId);
        claim.setStoreId(nearestStore == null ? null : nearestStore.getId());
        claim.setStatus("UNUSED");
        claim.setClaimedAt(now);
        couponClaimMapper.insert(claim);

        Coupon afterClaim = couponMapper.selectById(couponId);
        log.info("用户 {} 领取券 {}（{}），剩余库存 {}", userId, couponId, coupon.getTitle(),
                afterClaim.remainingStock());

        ClaimResultVO vo = new ClaimResultVO();
        vo.setClaimId(claim.getId());
        vo.setCouponId(couponId);
        vo.setCouponTitle(coupon.getTitle());
        vo.setRemainingStock(afterClaim.remainingStock());
        vo.setStoreId(nearestStore == null ? null : nearestStore.getId());
        vo.setStoreName(nearestStore == null ? null : nearestStore.getName());
        vo.setClaimedAt(now);
        return vo;
    }

    /**
     * 在当前半径内，找这张券最近的一家可用门店。
     *
     * <p>找不到就返回 null，调用方据此抛出「不在范围内」。</p>
     */
    private StoreDistanceVO findNearestUsableStore(Coupon coupon, double lat, double lng) {
        List<StoreDistanceVO> nearby = storeService.findNearby(lat, lng, null);
        if (nearby.isEmpty()) {
            return null;
        }
        if (coupon.getScope() == CouponScope.ALL) {
            // 全场通用：附近任意一家店都能用，最近的那家即可
            return nearby.get(0);
        }
        List<Long> bound = couponStoreMapper.selectStoreIdsByCouponId(coupon.getId());
        if (bound.isEmpty()) {
            return null;
        }
        return nearby.stream()
                .filter(s -> bound.contains(s.getId()))
                .findFirst()
                .orElse(null);
    }
}
