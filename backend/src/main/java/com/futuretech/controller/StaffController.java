package com.futuretech.controller;

import java.net.URI;
import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.futuretech.dto.admin.CreateStaffRequest;
import com.futuretech.dto.admin.EnabledRequest;
import com.futuretech.dto.admin.StaffDto;
import com.futuretech.service.StaffService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/admin/staff")
public class StaffController {

    private final StaffService staffService;

    public StaffController(StaffService staffService) {
        this.staffService = staffService;
    }

    @GetMapping
    public List<StaffDto> listStaff() {
        return staffService.listStaff();
    }

    @PostMapping
    public ResponseEntity<StaffDto> createStaff(@Valid @RequestBody CreateStaffRequest request) {
        StaffDto staff = staffService.createStaff(request);
        return ResponseEntity.created(URI.create("/api/admin/staff/" + staff.id())).body(staff);
    }

    @PatchMapping("/{id}/enabled")
    public StaffDto setEnabled(@PathVariable Long id, @Valid @RequestBody EnabledRequest request) {
        return staffService.setEnabled(id, request.enabled());
    }
}
