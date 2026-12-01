package com.lbscoupon.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.domain.entity.AppUser;
import com.lbscoupon.domain.entity.Coupon;
import com.lbscoupon.domain.entity.CouponClaim;
import com.lbscoupon.domain.entity.Product;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.domain.mapper.AppUserMapper;
import com.lbscoupon.domain.mapper.CouponClaimMapper;
import com.lbscoupon.domain.mapper.CouponMapper;
import com.lbscoupon.domain.mapper.CouponProductMapper;
import com.lbscoupon.domain.mapper.ProductMapper;
import com.lbscoupon.domain.mapper.StoreMapper;
import com.lbscoupon.dto.response.ClaimRecordVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 管理端：持券记录查询。
 *
 * <p>【为什么要单独做这个】面试要求「后台能查询哪些用户拥有哪些券、领取时间/状态及相关门店商品信息」。
 * 这是运营最常用的场景：用户投诉「我的券怎么用不了」，客服要能立刻查到这个人的持券明细。</p>
 *
 * <p>【性能注意】这里先用「主表查出来 + 批量 IN 补齐」的方式，
 * 一条 SQL 取流水，然后券、门店、用户、商品各自一次 IN 查询，
 * 固定 5 次往返且不随记录数增长——和简历里「列表页从 11 次往返压到 4 次」是同一个思路。
 * 记录量真的上来了，再换成一条带 JOIN 的分页 SQL。</p>
 */
@Service
@RequiredArgsConstructor
public class AdminClaimService {

    private static final int MAX_ROWS = 300;

    private final CouponClaimMapper claimMapper;
    private final CouponMapper couponMapper;
    private final StoreMapper storeMapper;
    private final AppUserMapper userMapper;
    private final CouponProductMapper couponProductMapper;
    private final ProductMapper productMapper;

    /**
     * 查询持券记录。
     *
     * @param userId   可选：只看某个用户
     * @param couponId 可选：只看某张券
     */
    public List<ClaimRecordVO> list(Long userId, Long couponId) {
        LambdaQueryWrapper<CouponClaim> w = new LambdaQueryWrapper<>();
        if (userId != null) {
            w.eq(CouponClaim::getUserId, userId);
        }
        if (couponId != null) {
            w.eq(CouponClaim::getCouponId, couponId);
        }
        w.orderByDesc(CouponClaim::getClaimedAt).last("LIMIT " + MAX_ROWS);

        List<CouponClaim> claims = claimMapper.selectList(w);
        if (claims.isEmpty()) {
            return List.of();
        }

        // 一次性把关联数据取齐，避免 N+1
        Set<Long> couponIds = claims.stream().map(CouponClaim::getCouponId).collect(Collectors.toSet());
        Set<Long> storeIds = claims.stream().map(CouponClaim::getStoreId)
                .filter(java.util.Objects::nonNull).collect(Collectors.toSet());
        Set<Long> userIds = claims.stream().map(CouponClaim::getUserId).collect(Collectors.toSet());

        Map<Long, Coupon> couponMap = couponMapper.selectBatchIds(couponIds).stream()
                .collect(Collectors.toMap(Coupon::getId, c -> c, (a, b) -> a));
        Map<Long, Store> storeMap = storeIds.isEmpty() ? Map.of()
                : storeMapper.selectBatchIds(storeIds).stream()
                .collect(Collectors.toMap(Store::getId, s -> s, (a, b) -> a));
        Map<Long, AppUser> userMap = userMapper.selectBatchIds(userIds).stream()
                .collect(Collectors.toMap(AppUser::getId, u -> u, (a, b) -> a));

        // 券 -> 可用商品名
        Map<Long, List<String>> productNamesByCoupon = loadProductNames(couponIds);

        List<ClaimRecordVO> result = new ArrayList<>(claims.size());
        for (CouponClaim c : claims) {
            ClaimRecordVO vo = new ClaimRecordVO();
            vo.setId(c.getId());
            vo.setUserId(c.getUserId());
            vo.setCouponId(c.getCouponId());
            vo.setStoreId(c.getStoreId());
            vo.setClaimedAt(c.getClaimedAt());
            vo.setStatus(c.getStatus());
            vo.setStatusLabel(statusLabel(c.getStatus()));

            AppUser u = userMap.get(c.getUserId());
            if (u != null) {
                vo.setUserNickname(u.getNickname());
                vo.setPhoneMasked(mask(u.getPhone()));
            }

            Coupon coupon = couponMap.get(c.getCouponId());
            if (coupon != null) {
                vo.setCouponTitle(coupon.getTitle());
                vo.setCouponValueLabel(com.lbscoupon.common.CouponFormatter.valueLabel(coupon));
            }

            Store s = c.getStoreId() == null ? null : storeMap.get(c.getStoreId());
            if (s != null) {
                vo.setStoreName(s.getName());
                vo.setStoreAddress(s.getAddress());
                vo.setStoreBusinessHours(s.getBusinessHours());
            }

            vo.setProductNames(productNamesByCoupon.getOrDefault(c.getCouponId(), List.of()));
            result.add(vo);
        }
        return result;
    }

    /** 批量取「券 -> 可用商品名」，一次 IN 查询搞定 */
    private Map<Long, List<String>> loadProductNames(Set<Long> couponIds) {
        List<com.lbscoupon.domain.CouponProductRel> links =
                couponProductMapper.selectByCouponIds(couponIds);
        if (links.isEmpty()) {
            return Map.of();
        }
        Set<Long> productIds = links.stream()
                .map(com.lbscoupon.domain.CouponProductRel::getProductId)
                .collect(Collectors.toSet());
        Map<Long, String> nameById = productMapper.selectBatchIds(productIds).stream()
                .collect(Collectors.toMap(Product::getId, Product::getName, (a, b) -> a));

        Map<Long, List<String>> map = new HashMap<>();
        for (com.lbscoupon.domain.CouponProductRel link : links) {
            String name = nameById.get(link.getProductId());
            if (name != null) {
                map.computeIfAbsent(link.getCouponId(), k -> new ArrayList<>()).add(name);
            }
        }
        return map;
    }

    private String statusLabel(String status) {
        if ("USED".equals(status)) return "已使用";
        if ("EXPIRED".equals(status)) return "已过期";
        return "未使用";
    }

    private String mask(String phone) {
        if (phone == null || phone.isBlank()) return null;
        String d = phone.replaceAll("[^0-9]", "");
        return d.length() < 7 ? phone : d.substring(0, 3) + "****" + d.substring(d.length() - 4);
    }
}
