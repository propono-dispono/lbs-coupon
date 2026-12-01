package com.lbscoupon.common;

import com.lbscoupon.domain.entity.Coupon;
import com.lbscoupon.domain.enums.CouponScope;
import com.lbscoupon.domain.enums.CouponType;

/**
 * 金额与券面文案的格式化。
 *
 * <p>【为什么单独抽出来】同一套「满 30 减 8」的文案要在列表、详情、我的券三处出现，
 * 如果每处各写一遍，改文案时必然会漏掉一处，用户就会看到两个版本的说法。</p>
 */
public final class CouponFormatter {

    private CouponFormatter() {
    }

    /** 分转「¥10」「¥9.90」 */
    public static String yuan(Integer cents) {
        if (cents == null) {
            return "";
        }
        int yuanPart = cents / 100;
        int fenPart = cents % 100;
        return fenPart == 0
                ? "¥" + yuanPart
                : String.format("¥%d.%02d", yuanPart, fenPart);
    }

    /**
     * 生成券面主文案。
     *
     * <p>示例：</p>
     * <ul>
     *   <li>CASH，faceValueCents=1000 → 「¥10」</li>
     *   <li>DISCOUNT，discountBp=5000 → 「5 折」；discountBp=8500 → 「8.5 折」</li>
     *   <li>THRESHOLD，thresholdCents=3000，faceValueCents=800 → 「满 30 减 8」</li>
     * </ul>
     */
    public static String valueLabel(Coupon coupon) {
        CouponType type = coupon.getType();
        if (type == null) {
            return "";
        }
        return switch (type) {
            case CASH -> yuan(coupon.getFaceValueCents());
            case DISCOUNT -> formatDiscount(coupon.getDiscountBp());
            case THRESHOLD -> "满 " + (coupon.getThresholdCents() / 100) + " 减 "
                    + (coupon.getFaceValueCents() == null ? 0 : coupon.getFaceValueCents() / 100);
        };
    }

    /** 基点转「5 折」：5000 → 5，8500 → 8.5 */
    private static String formatDiscount(Integer bp) {
        if (bp == null) {
            return "";
        }
        double zhe = bp / 1000.0;
        return (zhe == Math.floor(zhe) ? String.valueOf((int) zhe) : String.valueOf(zhe)) + " 折";
    }

    public static String typeLabel(CouponType type) {
        if (type == null) {
            return "";
        }
        return switch (type) {
            case CASH -> "代金券";
            case DISCOUNT -> "折扣券";
            case THRESHOLD -> "满减券";
        };
    }

    public static String scopeLabel(CouponScope scope) {
        if (scope == null) {
            return "";
        }
        return switch (scope) {
            case ALL -> "全场通用";
            case STORE -> "限指定门店";
            case PRODUCT -> "限指定商品";
        };
    }
}
