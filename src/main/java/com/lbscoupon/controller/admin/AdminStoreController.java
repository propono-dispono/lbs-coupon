package com.lbscoupon.controller.admin;

import com.lbscoupon.common.Result;
import com.lbscoupon.domain.entity.Store;
import com.lbscoupon.dto.request.StoreSaveRequest;
import com.lbscoupon.service.AdminCatalogService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 管理端：门店维护。
 */
@RestController
@RequestMapping("/api/admin/stores")
@RequiredArgsConstructor
public class AdminStoreController {

    private final AdminCatalogService adminCatalogService;

    @GetMapping
    public Result<List<Store>> list() {
        return Result.ok(adminCatalogService.listStores());
    }

    @PostMapping
    public Result<Store> create(@Valid @RequestBody StoreSaveRequest request) {
        return Result.ok(adminCatalogService.createStore(request));
    }

    @PutMapping("/{id}")
    public Result<Store> update(@PathVariable Long id, @Valid @RequestBody StoreSaveRequest request) {
        return Result.ok(adminCatalogService.updateStore(id, request));
    }

    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable Long id) {
        adminCatalogService.deleteStore(id);
        return Result.ok();
    }
}
