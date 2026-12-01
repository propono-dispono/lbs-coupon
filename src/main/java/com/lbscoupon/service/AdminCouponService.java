package com.lbscoupon.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.ErrorCode;
import com.lbscoupon.domain.entity.Coupon;
import com.lbscoupon.domain.entity.Product;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.domain.enums.CouponScope;
import com.lbscoupon.domain.enums.CouponType;
import com.lbscoupon.domain.mapper.CouponMapper;
import com.lbscoupon.domain.mapper.CouponProductMapper;
import com.lbscoupon.domain.mapper.CouponStoreMapper;
import com.lbscoupon.domain.mapper.ProductMapper;
import com.lbscoupon.domain.mapper.StoreMapper;
import com.lbscoupon.dto.request.CouponSaveRequest;
import com.lbscoupon.dto.response.AdminCouponVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 管理端的券维护：新增、编辑、上下架、删除，以及「可用门店 / 可用商品」的绑定。
 */
@Service
@RequiredArgsConstructor
public class AdminCouponService {

    private final CouponMapper couponMapper;
    private final CouponStoreMapper couponStoreMapper;
    private final CouponProductMapper couponProductMapper;
    private final StoreMapper storeMapper;
    private final ProductMapper productMapper;

    /** 管理端列表：全量返回（演示数据量小，不做分页；真实系统这里要加 Page） */
    public List<AdminCouponVO> list() {
        return couponMapper.selectList(new LambdaQueryWrapper<Coupon>()
                        .orderByDesc(Coupon::getId)).stream()
                .map(this::toVO)
                .toList();
    }

    public AdminCouponVO detail(Long id) {
        Coupon coupon = couponMapper.selectById(id);
        if (coupon == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "优惠券不存在");
        }
        return toVO(coupon);
    }

    /**
     * 新增券。券本身 + 门店绑定 + 商品绑定在同一个事务里完成。
     *
     * <p>【为什么必须一个事务】如果券插进去了、门店绑定失败了，库里就会留一张
     * 「谁都看不到」的券——因为 LBS 匹配完全依赖门店关联。这种半成品数据最难排查。</p>
     */
    @Transactional(rollbackFor = Exception.class)
    public Long create(CouponSaveRequest request) {
        validate(request, null);

        Coupon coupon = new Coupon();
        applyRequest(coupon, request);
        coupon.setClaimedCount(0);
        couponMapper.insert(coupon);

        saveRelations(coupon.getId(), request);
        return coupon.getId();
    }

    @Transactional(rollbackFor = Exception.class)
    public void update(Long id, CouponSaveRequest request) {
        Coupon exists = couponMapper.selectById(id);
        if (exists == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "优惠券不存在");
        }
        validate(request, exists);

        applyRequest(exists, request);
        couponMapper.updateById(exists);

        // 关联关系整体覆盖：先删后插最简单，也避免了「前端传了哪几条、要增删哪几条」的差异计算
        couponStoreMapper.deleteByCouponId(id);
        couponProductMapper.deleteByCouponId(id);
        saveRelations(id, request);
    }

    /** 上下架。下架后不出现在消费者端，但已领取的记录仍然有效 */
    @Transactional(rollbackFor = Exception.class)
    public void changeStatus(Long id, Integer status) {
        Coupon exists = couponMapper.selectById(id);
        if (exists == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "优惠券不存在");
        }
        if (status == null || (status != 0 && status != 1)) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "status 只能是 0 或 1");
        }
        exists.setStatus(status);
        couponMapper.updateById(exists);
    }

    @Transactional(rollbackFor = Exception.class)
    public void delete(Long id) {
        Coupon exists = couponMapper.selectById(id);
        if (exists == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "优惠券不存在");
        }
        // 关联表由外键 ON DELETE CASCADE 自动清理
        couponMapper.deleteById(id);
    }

    // ---------------------------------------------------------------- 内部方法

    /**
     * 业务规则校验。
     *
     * <p>【为什么校验不全都交给 @Valid】@Valid 只能表达「必填、非负」这类与上下文无关的规则。
     * 「scope=PRODUCT 时必须选商品」「折扣必须在 0 到 10 折之间」依赖多个字段的组合，
     * 只能在这里判断。两者分工：@Valid 拦格式，这里拦语义。</p>
     */
    private void validate(CouponSaveRequest req, Coupon existing) {
        CouponType type = parseType(req.getType());
        CouponScope scope = parseScope(req.getScope());

        if (req.getEndAt().isBefore(req.getStartAt()) || req.getEndAt().isEqual(req.getStartAt())) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "结束时间必须晚于开始时间");
        }

        if (type == CouponType.DISCOUNT) {
            if (req.getDiscountBp() == null || req.getDiscountBp() <= 0 || req.getDiscountBp() >= 10000) {
                throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "折扣必须在 0 到 10 折之间（不含 0 和 10）");
            }
        } else {
            if (req.getFaceValueCents() == null || req.getFaceValueCents() <= 0) {
                throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "代金券与满减券必须填写减免金额");
            }
            if (type == CouponType.THRESHOLD
                    && (req.getThresholdCents() == null || req.getThresholdCents() < req.getFaceValueCents())) {
                throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "满减门槛不能低于减免金额");
            }
        }

        if (scope != CouponScope.ALL && (req.getStoreIds() == null || req.getStoreIds().isEmpty())) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT,
                    scope == CouponScope.STORE ? "限门店券必须选择可用门店" : "限商品券必须选择可用门店");
        }
        if (scope == CouponScope.PRODUCT && (req.getProductIds() == null || req.getProductIds().isEmpty())) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT, "限商品券必须选择可用商品");
        }

        // 改库存时不能改到比已领取的还少，否则会出现「已领 50 张、库存 30 张」的负数剩余
        if (existing != null && req.getTotalStock() < existing.getClaimedCount()) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT,
                    "库存不能小于已领取数量（当前已领 " + existing.getClaimedCount() + " 张）");
        }
    }

    private void applyRequest(Coupon coupon, CouponSaveRequest req) {
        coupon.setTitle(req.getTitle());
        coupon.setType(parseType(req.getType()));
        coupon.setScope(parseScope(req.getScope()));
        coupon.setFaceValueCents(req.getFaceValueCents());
        coupon.setDiscountBp(req.getDiscountBp());
        coupon.setThresholdCents(req.getThresholdCents() == null ? 0 : req.getThresholdCents());
        coupon.setStartAt(req.getStartAt());
        coupon.setEndAt(req.getEndAt());
        coupon.setTotalStock(req.getTotalStock());
        coupon.setPerUserLimit(req.getPerUserLimit() == null ? 1 : req.getPerUserLimit());
        coupon.setStatus(req.getStatus() == null ? 1 : req.getStatus());
        coupon.setDescription(req.getDescription());
    }

    private void saveRelations(Long couponId, CouponSaveRequest req) {
        if (req.getStoreIds() != null && !req.getStoreIds().isEmpty()) {
            couponStoreMapper.insertBatch(couponId, req.getStoreIds());
        }
        if (req.getProductIds() != null && !req.getProductIds().isEmpty()) {
            couponProductMapper.insertBatch(couponId, req.getProductIds());
        }
    }

    private CouponType parseType(String raw) {
        try {
            return CouponType.valueOf(raw);
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT,
                    "券类型只能是 CASH、DISCOUNT 或 THRESHOLD");
        }
    }

    private CouponScope parseScope(String raw) {
        try {
            return CouponScope.valueOf(raw);
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT,
                    "适用范围只能是 ALL、STORE 或 PRODUCT");
        }
    }

    private AdminCouponVO toVO(Coupon coupon) {
        AdminCouponVO vo = new AdminCouponVO();
        // 手工复制字段而不是 BeanUtils.copyProperties，是为了让「哪些字段对外可见」一目了然
        vo.setId(coupon.getId());
        vo.setTitle(coupon.getTitle());
        vo.setType(coupon.getType());
        vo.setFaceValueCents(coupon.getFaceValueCents());
        vo.setDiscountBp(coupon.getDiscountBp());
        vo.setThresholdCents(coupon.getThresholdCents());
        vo.setStartAt(coupon.getStartAt());
        vo.setEndAt(coupon.getEndAt());
        vo.setTotalStock(coupon.getTotalStock());
        vo.setClaimedCount(coupon.getClaimedCount());
        vo.setPerUserLimit(coupon.getPerUserLimit());
        vo.setScope(coupon.getScope());
        vo.setStatus(coupon.getStatus());
        vo.setDescription(coupon.getDescription());
        vo.setCreatedAt(coupon.getCreatedAt());
        vo.setUpdatedAt(coupon.getUpdatedAt());

        List<Long> storeIds = couponStoreMapper.selectStoreIdsByCouponId(coupon.getId());
        vo.setStoreIds(storeIds);
        if (!storeIds.isEmpty()) {
            vo.setStoreNames(storeMapper.selectBatchIds(storeIds).stream().map(Store::getName).toList());
        } else {
            vo.setStoreNames(List.of());
        }

        List<Long> productIds = couponProductMapper.selectProductIdsByCouponId(coupon.getId());
        vo.setProductIds(productIds);
        if (!productIds.isEmpty()) {
            vo.setProductNames(productMapper.selectBatchIds(productIds).stream().map(Product::getName).toList());
        } else {
            vo.setProductNames(List.of());
        }
        return vo;
    }
}
