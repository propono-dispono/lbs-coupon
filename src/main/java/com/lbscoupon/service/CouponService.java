package com.lbscoupon.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.CouponFormatter;
import com.lbscoupon.common.ErrorCode;
import com.lbscoupon.domain.CouponStoreRel;
import com.lbscoupon.domain.entity.Coupon;
import com.lbscoupon.domain.entity.CouponClaim;
import com.lbscoupon.domain.entity.Product;
import com.lbscoupon.domain.enums.CouponScope;
import com.lbscoupon.domain.mapper.CouponClaimMapper;
import com.lbscoupon.domain.mapper.CouponMapper;
import com.lbscoupon.domain.mapper.CouponProductMapper;
import com.lbscoupon.domain.mapper.CouponStoreMapper;
import com.lbscoupon.domain.mapper.ProductMapper;
import com.lbscoupon.dto.response.CouponDetailVO;
import com.lbscoupon.dto.response.MyCouponVO;
import com.lbscoupon.dto.response.NearbyCouponVO;
import com.lbscoupon.dto.response.ProductVO;
import com.lbscoupon.dto.response.StoreDistanceVO;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 券查询服务。LBS 发券的核心逻辑都在这里。
 */
@Service
@RequiredArgsConstructor
public class CouponService {

    private static final Logger log = LoggerFactory.getLogger(CouponService.class);

    private final CouponMapper couponMapper;
    private final CouponStoreMapper couponStoreMapper;
    private final CouponProductMapper couponProductMapper;
    private final CouponClaimMapper couponClaimMapper;
    private final ProductMapper productMapper;
    private final StoreService storeService;

    /**
     * 查附近 5 公里内可领取的券。
     *
     * <p>【为什么是「券关联可用门店」而不是「券自带坐标」】券本身没有位置属性——
     * 一张「满 30 减 8」是全城通用的营销策略，它之所以在棠下能看到、在番禺看不到，
     * 是因为它绑定的门店里有一家在棠下。所以匹配路径必须是：
     * <b>我的坐标 → 附近门店 → 这些门店关联的券</b>，而不是反过来。</p>
     *
     * <p>【执行步骤，以棠下 (23.1245, 113.3615) 为例】</p>
     * <ol>
     *   <li>包围盒预筛 + 球面精算，得到 6 家 5km 内的门店（龙洞 8.34km、番禺 12.9km 被剔除）；</li>
     *   <li>用这 6 家店的 id 反查 coupon_store，得到绑定在它们身上的券；</li>
     *   <li>并上 scope=ALL 的全场通用券（它不建关联记录）；</li>
     *   <li>过滤掉下架、未开始、已过期、已抢光的券；</li>
     *   <li>对每张券，算出它在「我附近的可用门店」，取最近的那家作为展示与排序依据；</li>
     *   <li>按最近距离升序返回。</li>
     * </ol>
     *
     * <p>数据库往返次数固定为 4~5 次，不随门店数或券数增长——这是刻意避免 N+1 的结果。</p>
     */
    public List<NearbyCouponVO> findNearbyCoupons(double lat, double lng, Double radiusKm, Long userId) {
        // 第 1 步：附近门店（已按距离升序）
        List<StoreDistanceVO> nearbyStores = storeService.findNearby(lat, lng, radiusKm);
        if (nearbyStores.isEmpty()) {
            return List.of();
        }
        Set<Long> nearbyStoreIds = nearbyStores.stream()
                .map(StoreDistanceVO::getId)
                .collect(Collectors.toSet());

        // 第 2 步：这些门店关联的券
        Set<Long> candidateCouponIds = new HashSet<>(
                couponStoreMapper.selectCouponIdsByStoreIds(nearbyStoreIds));

        // 第 3 步：并上全场通用券——它没有门店关联记录，但任何有门店的地方都能用
        couponMapper.selectList(new LambdaQueryWrapper<Coupon>()
                        .select(Coupon::getId)
                        .eq(Coupon::getScope, CouponScope.ALL))
                .forEach(c -> candidateCouponIds.add(c.getId()));

        if (candidateCouponIds.isEmpty()) {
            return List.of();
        }

        // 第 4 步：取券并过滤。有效期条件交给数据库，库存条件放内存（因为要保留总库存用于展示）
        LocalDateTime now = LocalDateTime.now();
        List<Coupon> coupons = new ArrayList<>(couponMapper.selectList(new LambdaQueryWrapper<Coupon>()
                .in(Coupon::getId, candidateCouponIds)
                .eq(Coupon::getStatus, 1)
                .le(Coupon::getStartAt, now)
                .ge(Coupon::getEndAt, now)));
        coupons.removeIf(c -> !c.hasStock());

        if (coupons.isEmpty()) {
            return List.of();
        }

        List<Long> couponIds = coupons.stream().map(Coupon::getId).toList();

        // 第 5 步：一次性取回门店关联与我的领取记录，避免逐张券重复查询
        Map<Long, List<Long>> couponToStoreIds = loadCouponStoreMapping(couponIds);
        Map<Long, Integer> myClaimedCount = loadMyClaimedCount(couponIds, userId);

        // 第 6 步：组装 + 按最近距离排序
        List<NearbyCouponVO> result = new ArrayList<>();
        for (Coupon coupon : coupons) {
            List<StoreDistanceVO> usableStores = resolveUsableStores(coupon, nearbyStores, couponToStoreIds);
            // 在我附近一家可用门店都没有，这张券对我就等同于不存在
            if (usableStores.isEmpty()) {
                continue;
            }
            result.add(toVO(coupon, usableStores, myClaimedCount.getOrDefault(coupon.getId(), 0)));
        }

        result.sort(Comparator.comparingDouble(NearbyCouponVO::getNearestDistanceMeters));
        log.info("附近券查询 中心=({},{}) 半径={} 命中门店={} 可领券={}",
                lat, lng, radiusKm == null ? "默认" : radiusKm, nearbyStores.size(), result.size());
        return result;
    }

    /**
     * 券详情。
     *
     * @param lat 可为 null：不带坐标时，可用门店只列绑定关系，不算距离
     */
    public CouponDetailVO getDetail(Long couponId, Double lat, Double lng, Long userId) {
        Coupon coupon = couponMapper.selectById(couponId);
        if (coupon == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "优惠券不存在");
        }

        List<StoreDistanceVO> usableStores;
        if (lat != null && lng != null) {
            List<StoreDistanceVO> nearby = storeService.findNearby(lat, lng, null);
            Set<Long> nearIds = nearby.stream().map(StoreDistanceVO::getId).collect(Collectors.toSet());
            if (coupon.getScope() == CouponScope.ALL) {
                usableStores = nearby;
            } else {
                List<Long> bound = couponStoreMapper.selectStoreIdsByCouponId(couponId);
                usableStores = nearby.stream().filter(s -> bound.contains(s.getId())).toList();
            }
            if (usableStores.isEmpty() && !nearIds.isEmpty()) {
                log.debug("券 {} 在当前位置 5km 内无可用门店", couponId);
            }
        } else {
            List<Long> bound = couponStoreMapper.selectStoreIdsByCouponId(couponId);
            usableStores = bound.isEmpty()
                    ? List.of()
                    : storeService.findByIds(bound);
        }

        CouponDetailVO vo = new CouponDetailVO();
        fillCommonFields(vo, coupon, usableStores, claimCountOf(couponId, userId));
        vo.setProducts(loadProducts(couponId, coupon.getScope()));
        return vo;
    }

    /** 我的券：按领取时间倒序 */
    public List<MyCouponVO> findMyCoupons(Long userId) {
        List<CouponClaim> claims = couponClaimMapper.selectList(new LambdaQueryWrapper<CouponClaim>()
                .eq(CouponClaim::getUserId, userId)
                .orderByDesc(CouponClaim::getClaimedAt));
        if (claims.isEmpty()) {
            return List.of();
        }

        List<Long> couponIds = claims.stream().map(CouponClaim::getCouponId).toList();
        Map<Long, Coupon> couponMap = couponMapper.selectList(new LambdaQueryWrapper<Coupon>()
                        .in(Coupon::getId, couponIds)).stream()
                .collect(Collectors.toMap(Coupon::getId, c -> c, (a, b) -> a));

        List<Long> storeIds = claims.stream()
                .map(CouponClaim::getStoreId).filter(java.util.Objects::nonNull).toList();
        Map<Long, String> storeNames = storeIds.isEmpty()
                ? Map.of()
                : storeService.findByIds(storeIds).stream()
                .collect(Collectors.toMap(StoreDistanceVO::getId, StoreDistanceVO::getName, (a, b) -> a));

        List<MyCouponVO> result = new ArrayList<>();
        for (CouponClaim claim : claims) {
            Coupon coupon = couponMap.get(claim.getCouponId());
            if (coupon == null) {
                continue;
            }
            MyCouponVO vo = new MyCouponVO();
            vo.setClaimId(claim.getId());
            vo.setCouponId(coupon.getId());
            vo.setTitle(coupon.getTitle());
            vo.setValueLabel(CouponFormatter.valueLabel(coupon));
            vo.setTypeLabel(CouponFormatter.typeLabel(coupon.getType()));
            vo.setStatus(claim.getStatus());
            vo.setStatusLabel(switch (claim.getStatus()) {
                case "USED" -> "已使用";
                case "EXPIRED" -> "已过期";
                default -> "未使用";
            });
            vo.setStoreName(storeNames.get(claim.getStoreId()));
            vo.setClaimedAt(claim.getClaimedAt());
            vo.setEndAt(coupon.getEndAt());
            result.add(vo);
        }
        return result;
    }

    // ---------------------------------------------------------------- 内部方法

    /**
     * 判断一张券在「我附近的这些门店」里，哪些真的能用。
     *
     * <p>【ALL 类型的特殊处理】全场通用券不建门店关联，语义是「任何门店都能用」，
     * 所以它在我附近的可用门店 = 我附近的全部门店。如果这里也去查关联表，
     * 会得到空集合，前端就会显示一张「附近看不到任何可用门店」的券——明显是错的。</p>
     */
    private List<StoreDistanceVO> resolveUsableStores(Coupon coupon,
                                                      List<StoreDistanceVO> nearbyStores,
                                                      Map<Long, List<Long>> couponToStoreIds) {
        if (coupon.getScope() == CouponScope.ALL) {
            return nearbyStores;
        }
        List<Long> boundStoreIds = couponToStoreIds.getOrDefault(coupon.getId(), List.of());
        if (boundStoreIds.isEmpty()) {
            return List.of();
        }
        Set<Long> boundSet = new HashSet<>(boundStoreIds);
        return nearbyStores.stream().filter(s -> boundSet.contains(s.getId())).toList();
    }

    private Map<Long, List<Long>> loadCouponStoreMapping(List<Long> couponIds) {
        Map<Long, List<Long>> mapping = new HashMap<>();
        for (CouponStoreRel rel : couponStoreMapper.selectByCouponIds(couponIds)) {
            mapping.computeIfAbsent(rel.getCouponId(), k -> new ArrayList<>()).add(rel.getStoreId());
        }
        return mapping;
    }

    private Map<Long, Integer> loadMyClaimedCount(List<Long> couponIds, Long userId) {
        if (userId == null) {
            return Map.of();
        }
        Map<Long, Integer> counts = new HashMap<>();
        for (CouponClaim claim : couponClaimMapper.selectList(new LambdaQueryWrapper<CouponClaim>()
                .eq(CouponClaim::getUserId, userId)
                .in(CouponClaim::getCouponId, couponIds))) {
            counts.merge(claim.getCouponId(), 1, Integer::sum);
        }
        return counts;
    }

    private int claimCountOf(Long couponId, Long userId) {
        return userId == null ? 0 : couponClaimMapper.countByCouponAndUser(couponId, userId);
    }

    private NearbyCouponVO toVO(Coupon coupon, List<StoreDistanceVO> usableStores, int claimedByMe) {
        NearbyCouponVO vo = new NearbyCouponVO();
        fillCommonFields(vo, coupon, usableStores, claimedByMe);
        return vo;
    }

    private void fillCommonFields(NearbyCouponVO vo, Coupon coupon,
                                  List<StoreDistanceVO> usableStores, int claimedByMe) {
        vo.setId(coupon.getId());
        vo.setTitle(coupon.getTitle());
        vo.setType(coupon.getType() == null ? null : coupon.getType().name());
        vo.setTypeLabel(CouponFormatter.typeLabel(coupon.getType()));
        vo.setValueLabel(CouponFormatter.valueLabel(coupon));
        vo.setThresholdCents(coupon.getThresholdCents());
        vo.setFaceValueCents(coupon.getFaceValueCents());
        vo.setDiscountBp(coupon.getDiscountBp());
        vo.setScope(coupon.getScope() == null ? null : coupon.getScope().name());
        vo.setScopeLabel(CouponFormatter.scopeLabel(coupon.getScope()));
        vo.setDescription(coupon.getDescription());
        vo.setStartAt(coupon.getStartAt());
        vo.setEndAt(coupon.getEndAt());

        // 剩余有效期：用户最关心「还剩几天能领」，这比一个绝对日期直观得多
        if (coupon.getEndAt() != null) {
            long days = java.time.temporal.ChronoUnit.DAYS.between(
                    java.time.LocalDate.now(), coupon.getEndAt().toLocalDate());
            vo.setDaysLeft(days);
            vo.setValidLabel(days <= 0 ? "今天到期" : (days <= 3 ? "剩 " + days + " 天" : "剩 " + days + " 天"));
        }
        vo.setTotalStock(coupon.getTotalStock());
        vo.setClaimedCount(coupon.getClaimedCount());
        vo.setRemainingStock(coupon.remainingStock());
        vo.setClaimedByMe(claimedByMe);
        vo.setPerUserLimit(coupon.getPerUserLimit());

        if (!usableStores.isEmpty()) {
            StoreDistanceVO nearest = usableStores.get(0);
            vo.setNearestDistanceMeters(nearest.getDistanceMeters());
            vo.setNearestDistanceText(nearest.getDistanceText());
            vo.setNearestStoreName(nearest.getName());
        }
        vo.setAvailableStoreCount(usableStores.size());
        vo.setAvailableStores(usableStores);

        // 能否领取：库存、限领两个条件。有效期已经在查询时过滤过
        boolean reachedLimit = claimedByMe >= coupon.getPerUserLimit();
        boolean claimable = coupon.hasStock() && !reachedLimit;
        vo.setClaimable(claimable);
        if (!claimable) {
            vo.setUnclaimableReason(coupon.hasStock() ? "已达领取上限" : "已抢光");
        }
    }

    private List<ProductVO> loadProducts(Long couponId, CouponScope scope) {
        if (scope != CouponScope.PRODUCT) {
            // 非单品券：返回空列表，前端理解为「全部商品可用」
            return List.of();
        }
        List<Long> productIds = couponProductMapper.selectProductIdsByCouponId(couponId);
        if (productIds.isEmpty()) {
            return List.of();
        }
        List<Product> products = productMapper.selectBatchIds(productIds);
        List<ProductVO> result = new ArrayList<>();
        for (Product p : products) {
            ProductVO vo = new ProductVO();
            vo.setId(p.getId());
            vo.setName(p.getName());
            vo.setSku(p.getSku());
            vo.setPriceCents(p.getPriceCents());
            vo.setPriceText(CouponFormatter.yuan(p.getPriceCents()));
            vo.setCategory(p.getCategory());
            vo.setStatus(p.getStatus());
            result.add(vo);
        }
        return result;
    }
}
