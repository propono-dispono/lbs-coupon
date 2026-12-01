package com.lbscoupon.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.common.BusinessException;
import com.lbscoupon.common.ErrorCode;
import com.lbscoupon.domain.entity.Coupon;
import com.lbscoupon.domain.entity.Product;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.domain.mapper.CouponMapper;
import com.lbscoupon.domain.mapper.CouponStoreMapper;
import com.lbscoupon.domain.mapper.ProductMapper;
import com.lbscoupon.domain.mapper.StoreMapper;
import com.lbscoupon.dto.request.ProductSaveRequest;
import com.lbscoupon.dto.request.StoreSaveRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * 门店与商品的基础维护。
 *
 * <p>【为什么合在一个类里】这两个资源的操作完全是同一套模板（增删改查 + 上下架），
 * 拆成两个类会产生两份几乎一样的代码。它们的业务复杂度不足以各自独立。</p>
 */
@Service
@RequiredArgsConstructor
public class AdminCatalogService {

    private final StoreMapper storeMapper;
    private final ProductMapper productMapper;
    private final CouponStoreMapper couponStoreMapper;
    private final CouponMapper couponMapper;

    // ------------------------------------------------------------ 门店

    public List<Store> listStores() {
        return storeMapper.selectList(new LambdaQueryWrapper<Store>().orderByAsc(Store::getId));
    }

    public Store createStore(StoreSaveRequest req) {
        Store store = new Store();
        apply(store, req);
        storeMapper.insert(store);
        return store;
    }

    public Store updateStore(Long id, StoreSaveRequest req) {
        Store store = storeMapper.selectById(id);
        if (store == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "门店不存在");
        }
        apply(store, req);
        storeMapper.updateById(store);
        return store;
    }

    /**
     * 删除门店。
     *
     * <p>【为什么先检查被哪些券引用】外键 CASCADE 会静默地把券与这家店的关联一起删掉，
     * 结果是「券还在，但它绑定的门店少了一家」——管理端看到的是券还在，消费者端却看不到。
     * 与其让使用者事后困惑，不如当场拒绝并告诉他是哪几张券在用。</p>
     */
    public void deleteStore(Long id) {
        Store store = storeMapper.selectById(id);
        if (store == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "门店不存在");
        }
        int referenced = couponStoreMapper.selectCouponIdsByStoreIds(List.of(id)).size();
        if (referenced > 0) {
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT,
                    "该门店被 " + referenced + " 张券引用，请先在券的可用门店中移除它");
        }
        storeMapper.deleteById(id);
    }

    private void apply(Store store, StoreSaveRequest req) {
        store.setName(req.getName());
        store.setBrand(req.getBrand());
        store.setAddress(req.getAddress());
        store.setCity(req.getCity());
        store.setLat(req.getLat());
        store.setLng(req.getLng());
        store.setPhone(req.getPhone());
        store.setStatus(req.getStatus() == null ? 1 : req.getStatus());
    }

    // ------------------------------------------------------------ 商品

    public List<Product> listProducts() {
        return productMapper.selectList(new LambdaQueryWrapper<Product>().orderByAsc(Product::getId));
    }

    public Product createProduct(ProductSaveRequest req) {
        Product product = new Product();
        apply(product, req);
        productMapper.insert(product);
        return product;
    }

    public Product updateProduct(Long id, ProductSaveRequest req) {
        Product product = productMapper.selectById(id);
        if (product == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "商品不存在");
        }
        apply(product, req);
        productMapper.updateById(product);
        return product;
    }

    public void deleteProduct(Long id) {
        Product product = productMapper.selectById(id);
        if (product == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "商品不存在");
        }
        productMapper.deleteById(id);
    }

    private void apply(Product product, ProductSaveRequest req) {
        product.setName(req.getName());
        product.setSku(req.getSku());
        product.setPriceCents(req.getPriceCents());
        product.setCategory(req.getCategory());
        product.setStatus(req.getStatus() == null ? 1 : req.getStatus());
    }

    /** 供管理端首页做统计用 */
    public long countCoupons() {
        return couponMapper.selectCount(null);
    }

    public List<Coupon> listAllCoupons() {
        return couponMapper.selectList(null);
    }

    /**
     * 管理端总览数据。
     *
     * <p>【为什么要有这个】后台一进去就是一张大表格，看不出「现在整体什么状况」。
     * 运营最关心的其实是三件事：上架了多少券、今天领出去多少、哪些券快没了。</p>
     */
    public java.util.Map<String, Object> stats() {
        java.util.Map<String, Object> body = new java.util.LinkedHashMap<>();

        long couponTotal = couponMapper.selectCount(null);
        long couponOnline = couponMapper.selectCount(
                new LambdaQueryWrapper<Coupon>().eq(Coupon::getStatus, 1));
        long storeTotal = storeMapper.selectCount(null);
        long productTotal = productMapper.selectCount(null);

        // 已领总量：把券上的冗余计数加起来即可，不用扫领取流水表
        long claimedTotal = couponMapper.selectList(null).stream()
                .mapToLong(c -> c.getClaimedCount() == null ? 0 : c.getClaimedCount())
                .sum();

        // 库存告警：剩余不足 20 张且仍在上架的券
        long lowStock = couponMapper.selectList(
                        new LambdaQueryWrapper<Coupon>().eq(Coupon::getStatus, 1)).stream()
                .filter(c -> c.remainingStock() < 20)
                .count();

        body.put("couponTotal", couponTotal);
        body.put("couponOnline", couponOnline);
        body.put("storeTotal", storeTotal);
        body.put("productTotal", productTotal);
        body.put("claimedTotal", claimedTotal);
        body.put("lowStockCount", lowStock);
        return body;
    }
}
