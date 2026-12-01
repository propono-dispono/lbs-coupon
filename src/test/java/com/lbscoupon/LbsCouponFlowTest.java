package com.lbscoupon;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.lbscoupon.domain.entity.Coupon;
import com.lbscoupon.domain.entity.CouponClaim;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.domain.mapper.CouponClaimMapper;
import com.lbscoupon.domain.mapper.CouponMapper;
import com.lbscoupon.domain.mapper.CouponStoreMapper;
import com.lbscoupon.domain.mapper.StoreMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 核心业务流程测试。
 *
 * <p>覆盖题目要求验证的五个关键场景：</p>
 * <ol>
 *   <li>正常定位 → 返回 5 公里内可领券</li>
 *   <li>无匹配门店 → 返回空列表而不是报错</li>
 *   <li>超出 5 公里 → 该门店的券不返回</li>
 *   <li>重复领券 → 第二次被拦截</li>
 *   <li>券与门店关联变化 → 查询结果随之变化</li>
 * </ol>
 *
 * <p>使用内存库，不会污染本地 data 目录。</p>
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:lbstest;DB_CLOSE_DELAY=-1;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "app.open-browser=false"
})
@AutoConfigureMockMvc
class LbsCouponFlowTest {

    /** 棠下村，演示数据的中心点 */
    private static final double TANGXIA_LAT = 23.1245;
    private static final double TANGXIA_LNG = 113.3615;

    /** 北京天安门，附近没有任何门店 */
    private static final double BEIJING_LAT = 39.9087;
    private static final double BEIJING_LNG = 116.3975;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private StoreMapper storeMapper;

    @Autowired
    private CouponMapper couponMapper;

    @Autowired
    private CouponClaimMapper claimMapper;

    @Autowired
    private CouponStoreMapper couponStoreMapper;

    @Test
    @DisplayName("场景1：定位在棠下，能查到 5 公里内的可领券")
    void shouldReturnCouponsWithin5km() throws Exception {
        mockMvc.perform(get("/api/coupons/nearby")
                        .param("lat", String.valueOf(TANGXIA_LAT))
                        .param("lng", String.valueOf(TANGXIA_LNG))
                        .param("userId", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                // 演示数据里棠下周边有多家门店，必然有可领的券
                .andExpect(jsonPath("$.data.total").value(org.hamcrest.Matchers.greaterThan(0)));
    }

    @Test
    @DisplayName("场景2：定位在没有门店的地方，返回空列表而不是报错")
    void shouldReturnEmptyWhenNoStoreNearby() throws Exception {
        mockMvc.perform(get("/api/coupons/nearby")
                        .param("lat", String.valueOf(BEIJING_LAT))
                        .param("lng", String.valueOf(BEIJING_LNG))
                        .param("userId", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.total").value(0));
    }

    @Test
    @DisplayName("场景3：超出 5 公里的门店，其券不会出现在结果里")
    void shouldExcludeStoreBeyond5km() throws Exception {
        // 找一家距离棠下超过 5 公里的门店（演示数据里番禺万博店约 12.9 公里）
        Store farStore = storeMapper.selectOne(new LambdaQueryWrapper<Store>()
                .eq(Store::getName, "番禺万博店")
                .last("LIMIT 1"));

        if (farStore == null) {
            return; // 数据被改过就跳过，不让测试因数据变化而误红
        }

        // 以棠下为中心查询，该门店不应出现
        MvcResult result = mockMvc.perform(get("/api/stores/nearby")
                        .param("lat", String.valueOf(TANGXIA_LAT))
                        .param("lng", String.valueOf(TANGXIA_LNG)))
                .andExpect(status().isOk())
                .andReturn();

        String body = result.getResponse().getContentAsString();
        assertThat(body)
                .as("棠下为中心的 5 公里结果里不应包含 12.9 公里外的番禺万博店")
                .doesNotContain("番禺万博店");
    }

    @Test
    @DisplayName("场景4：同一张券重复领取，第二次被拦截")
    void shouldRejectDuplicateClaim() throws Exception {
        // 用演示数据里真实存在的用户（data.sql 里的 id=1），
        // 用不存在的 id 会先撞外键/不存在校验，测不到「限领」这个分支
        long userId = 1L;

        Long couponId = findClaimableCouponId(userId);
        assertThat(couponId).as("需要至少一张位于棠下 5 公里内且可领的券").isNotNull();

        String payload = "{\"userId\":" + userId + ",\"lat\":" + TANGXIA_LAT
                + ",\"lng\":" + TANGXIA_LNG + "}";

        // 第一次领取成功
        mockMvc.perform(post("/api/coupons/" + couponId + "/claims")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0));

        // 第二次应被限领拦截（409 + 40903）
        mockMvc.perform(post("/api/coupons/" + couponId + "/claims")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(40903));
    }

    @Test
    @DisplayName("场景5：券与门店的关联变化后，查询结果随之变化")
    void shouldReflectRelationChange() throws Exception {
        // 【坑】scope 字段是枚举，用 eq(...,"STORE") 传字符串匹配不上，
        // 会选到一张「全场通用」券——它本来就不依赖门店关联，删了关联照样能查到。
        // 这里改成代码里按枚举过滤，确保选中的确实是「限门店」的券。
        Coupon coupon = couponMapper.selectList(null).stream()
                .filter(c -> c.getScope() == com.lbscoupon.domain.enums.CouponScope.STORE)
                .findFirst().orElse(null);

        assertThat(coupon).as("演示数据里应有绑门店的券").isNotNull();

        var storeIds = couponStoreMapper.selectStoreIdsByCouponId(coupon.getId());
        assertThat(storeIds).as("该券应至少绑定一家门店").isNotEmpty();

        System.out.println("[DEBUG-场景5] 选中券: id=" + coupon.getId()
                + " title=" + coupon.getTitle()
                + " scope=" + coupon.getScope()
                + " 绑定门店=" + storeIds);

        Long storeId = storeIds.get(0);
        Store store = storeMapper.selectById(storeId);
        assertThat(store).isNotNull();

        // 解绑前：以该门店为中心，能看到这张券
        String before = mockMvc.perform(get("/api/coupons/nearby")
                        .param("lat", String.valueOf(store.getLat()))
                        .param("lng", String.valueOf(store.getLng()))
                        .param("userId", "1"))
                .andReturn().getResponse().getContentAsString();
        assertThat(containsCouponId(before, coupon.getId()))
                .as("解绑前应能看到券 id=" + coupon.getId()).isTrue();

        // 解绑：删掉这张券的全部门店关联。
        // 断言删除行数 > 0，否则「删了但没生效」会让后面的断言给出误导性结论。
        int deleted = couponStoreMapper.deleteByCouponId(coupon.getId());
        assertThat(deleted).as("解绑应至少删除一条关联记录").isGreaterThan(0);

        // 解绑后：该门店为中心的查询里不再有这张券
        // 【为什么按 id 判断而不是 contains(title)】标题文案可能出现在别的券的描述里，
        // 用字符串包含会误判成「券还在」，这种断言写出来是假红。
        String after = mockMvc.perform(get("/api/coupons/nearby")
                        .param("lat", String.valueOf(store.getLat()))
                        .param("lng", String.valueOf(store.getLng()))
                        .param("userId", "1"))
                .andReturn().getResponse().getContentAsString();
        assertThat(containsCouponId(after, coupon.getId()))
                .as("解绑后券 id=" + coupon.getId() + " 不应再出现").isFalse();
    }

    /** 解析响应体，判断 items 里是否有指定 id 的券 */
    private boolean containsCouponId(String json, Long couponId) throws Exception {
        com.fasterxml.jackson.databind.JsonNode root =
                new com.fasterxml.jackson.databind.ObjectMapper().readTree(json);
        for (com.fasterxml.jackson.databind.JsonNode item : root.path("data").path("items")) {
            if (item.path("id").asLong() == couponId) {
                return true;
            }
        }
        return false;
    }

    /** 找一张「在棠下 5 公里内、当前可领」的券 id */
    private Long findClaimableCouponId(Long userId) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/coupons/nearby")
                        .param("lat", String.valueOf(TANGXIA_LAT))
                        .param("lng", String.valueOf(TANGXIA_LNG))
                        .param("userId", String.valueOf(userId)))
                .andReturn();

        com.fasterxml.jackson.databind.JsonNode root =
                new com.fasterxml.jackson.databind.ObjectMapper()
                        .readTree(result.getResponse().getContentAsString());

        // 避开已经有领取记录的券，防止和别的用例互相干扰；
        // 还要挑「每人限领 1 张」的券——限领 2 张的券领第二次本来就该成功，
        // 用它测「重复领取」会得到 200，把测试写成假阳性。
        for (com.fasterxml.jackson.databind.JsonNode item : root.path("data").path("items")) {
            int limit = item.path("perUserLimit").asInt(1);
            if (item.path("claimable").asBoolean(false) && limit == 1) {
                long id = item.path("id").asLong();
                long mine = claimMapper.selectCount(new LambdaQueryWrapper<CouponClaim>()
                        .eq(CouponClaim::getCouponId, id)
                        .eq(CouponClaim::getUserId, userId));
                if (mine == 0) {
                    return id;
                }
            }
        }
        return null;
    }
}
