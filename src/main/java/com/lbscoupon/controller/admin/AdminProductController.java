package com.lbscoupon.controller.admin;

import com.lbscoupon.common.Result;
import com.lbscoupon.domain.entity.Product;
import com.lbscoupon.dto.request.ProductSaveRequest;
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
 * 管理端：商品维护。
 */
@RestController
@RequestMapping("/api/admin/products")
@RequiredArgsConstructor
public class AdminProductController {

    private final AdminCatalogService adminCatalogService;

    @GetMapping
    public Result<List<Product>> list() {
        return Result.ok(adminCatalogService.listProducts());
    }

    @PostMapping
    public Result<Product> create(@Valid @RequestBody ProductSaveRequest request) {
        return Result.ok(adminCatalogService.createProduct(request));
    }

    @PutMapping("/{id}")
    public Result<Product> update(@PathVariable Long id, @Valid @RequestBody ProductSaveRequest request) {
        return Result.ok(adminCatalogService.updateProduct(id, request));
    }

    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable Long id) {
        adminCatalogService.deleteProduct(id);
        return Result.ok();
    }
}
