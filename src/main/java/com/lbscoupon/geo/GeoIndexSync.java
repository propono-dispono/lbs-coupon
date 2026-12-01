package com.lbscoupon.geo;

import com.lbscoupon.domain.entity.Store;

import java.util.List;

/**
 * 门店地理索引的同步能力。
 *
 * <p>只有把门店坐标放进外部索引（如 Redis GEO）的实现才需要它。
 * 内存策略不需要实现这个接口——它每次都直接查库。</p>
 *
 * <p>管理端新增/修改/删除门店时，通过 {@code ObjectProvider<GeoIndexSync>} 判断当前策略是否需要同步，
 * 这样两种模式下管理端代码完全一样，不用写 if-else 判断模式。</p>
 */
public interface GeoIndexSync {

    /** 新增或更新一家门店的位置 */
    void syncStore(Store store);

    /** 删除一家门店的位置 */
    void removeStore(Long storeId);

    /** 全量重建索引，通常在启动时调用 */
    void syncAll(List<Store> stores);
}
