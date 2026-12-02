package com.futuretech.service;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.futuretech.dto.build.SaveBuildRequest;
import com.futuretech.dto.build.SavedBuildDto;
import com.futuretech.dto.build.SavedBuildSummaryDto;
import com.futuretech.dto.forge.BuildCheckRequest;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.entity.BuildItem;
import com.futuretech.entity.Product;
import com.futuretech.entity.SavedBuild;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.BuildSource;
import com.futuretech.entity.enums.BuildVisibility;
import com.futuretech.exception.ConflictException;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.exception.ResourceNotFoundException;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.SavedBuildRepository;
import com.futuretech.repository.UserRepository;

/**
 * "My builds": every method gets the user id from the JWT and only touches that user's builds.
 * Incompatible builds may be saved (a half-finished build is a normal draft); the report says what's wrong.
 */
@Service
public class SavedBuildService {

    static final int MAX_BUILDS_PER_USER = 20;

    private final SavedBuildRepository buildRepository;
    private final UserRepository userRepository;
    private final ProductRepository productRepository;
    private final CompatibilityService compatibilityService;

    public SavedBuildService(SavedBuildRepository buildRepository, UserRepository userRepository,
                             ProductRepository productRepository, CompatibilityService compatibilityService) {
        this.buildRepository = buildRepository;
        this.userRepository = userRepository;
        this.productRepository = productRepository;
        this.compatibilityService = compatibilityService;
    }

    @Transactional
    public SavedBuildDto saveBuild(Long userId, SaveBuildRequest request) {
        if (buildRepository.countByUserId(userId) >= MAX_BUILDS_PER_USER) {
            throw new ConflictException("You can keep at most " + MAX_BUILDS_PER_USER
                    + " builds. Delete one to save a new one.");
        }
        // Same checks as the live builder: unknown/hidden products, non-PC parts, two CPUs... give a 400
        CompatibilityReport report = compatibilityService.check(request.items());

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User " + userId + " not found"));
        SavedBuild build = new SavedBuild();
        build.setUser(user);
        build.setSource(request.source() == null ? BuildSource.MANUAL : request.source());
        copyFields(request, build);
        share(build, request.visibility() == null ? BuildVisibility.PRIVATE : request.visibility(), report);
        addItems(build, request.items());
        buildRepository.save(build);
        return toDto(build);
    }

    @Transactional(readOnly = true)
    public List<SavedBuildSummaryDto> getMyBuilds(Long userId) {
        return buildRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId).stream()
                .map(SavedBuildService::toSummary)
                .toList();
    }

    @Transactional(readOnly = true)
    public SavedBuildDto getMyBuild(Long userId, Long buildId) {
        return toDto(findMyBuild(userId, buildId));
    }

    /**
     * Replaces the name, use case, budget and every part. The source (MANUAL/AI) stays, and so does the
     * visibility unless the request sets one; a shared build must still be shareable with its new parts.
     */
    @Transactional
    public SavedBuildDto updateBuild(Long userId, Long buildId, SaveBuildRequest request) {
        SavedBuild build = findMyBuild(userId, buildId);
        CompatibilityReport report = compatibilityService.check(request.items());

        copyFields(request, build);
        share(build, request.visibility() == null ? build.getVisibility() : request.visibility(), report);
        build.getItems().clear();
        // build_items has UNIQUE (build_id, product_id) and Hibernate runs INSERTs before DELETEs,
        // so keeping a part would clash with its own old row: delete the old rows first
        buildRepository.flush();
        addItems(build, request.items());
        return toDto(build);
    }

    @Transactional
    public void deleteBuild(Long userId, Long buildId) {
        buildRepository.delete(findMyBuild(userId, buildId));   // build_items go with it (ON DELETE CASCADE)
    }

    private SavedBuild findMyBuild(Long userId, Long buildId) {
        return buildRepository.findByIdAndUserId(buildId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Build " + buildId + " not found"));
    }

    private static void copyFields(SaveBuildRequest request, SavedBuild build) {
        build.setName(request.name().trim());
        build.setUseCase(Text.trimToNull(request.useCase()));
        build.setBudget(request.budget());
    }

    /**
     * Sets who can see the build. Only a compatible, complete build may be shared: the shop must never offer
     * a broken PC. sharedAt is set when it becomes shared and kept while it stays shared.
     */
    private static void share(SavedBuild build, BuildVisibility visibility, CompatibilityReport report) {
        if (visibility.isShared() && !(report.compatible() && report.complete())) {
            throw new InvalidInputException("visibility",
                    "Only a compatible, complete build can be shared in the shop. Fix it or keep it private.");
        }
        if (!visibility.isShared()) {
            build.setSharedAt(null);
        } else if (!build.getVisibility().isShared()) {
            build.setSharedAt(LocalDateTime.now());
        }
        build.setVisibility(visibility);
    }

    /** Products were checked by compatibilityService.check, so they all exist and are sold. */
    private void addItems(SavedBuild build, List<BuildCheckRequest.Item> items) {
        Map<Long, Integer> quantities = CompatibilityService.mergeQuantities(items);
        Map<Long, Product> products = productRepository.findAllById(quantities.keySet()).stream()
                .collect(Collectors.toMap(Product::getId, Function.identity()));
        quantities.forEach((productId, quantity) -> {
            BuildItem item = new BuildItem();
            item.setProduct(products.get(productId));
            item.setQuantity(quantity);
            build.addItem(item);
        });
    }

    /**
     * The report is calculated now, not stored: prices and products change, so a saved build always
     * shows today's truth. Hidden products stay in the build, marked unavailable, and are left out of
     * the check (they can't be bought, so they can't make the build work). Also used by ForgeModelService.
     */
    SavedBuildDto toDto(SavedBuild build) {
        List<SavedBuildDto.Line> lines = build.getItems().stream().map(SavedBuildService::line).toList();
        List<BuildCheckRequest.Item> available = build.getItems().stream()
                .filter(i -> isSold(i.getProduct()))
                .map(i -> new BuildCheckRequest.Item(i.getProduct().getId(), i.getQuantity()))
                .toList();
        CompatibilityReport report = compatibilityService.check(available);
        return new SavedBuildDto(build.getId(), build.getName(), build.getSource(), build.getVisibility(),
                build.getUseCase(), build.getBudget(), build.getCreatedAt(), lines, report);
    }

    /** Also used by ForgeModelService for the shop's list. */
    static SavedBuildSummaryDto toSummary(SavedBuild build) {
        int parts = build.getItems().stream().mapToInt(BuildItem::getQuantity).sum();
        BigDecimal total = build.getItems().stream()
                .filter(i -> isSold(i.getProduct()))
                .map(SavedBuildService::lineTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new SavedBuildSummaryDto(build.getId(), build.getName(), build.getSource(), build.getVisibility(),
                build.getUseCase(), build.getBudget(), parts, total, build.getCreatedAt());
    }

    /** Every part still sold and in stock in the needed quantity: the whole build can be bought today. */
    static boolean canBeBoughtNow(SavedBuild build) {
        return build.getItems().stream().allMatch(i -> isSold(i.getProduct())
                && i.getProduct().getStockQuantity() >= i.getQuantity());
    }

    private static SavedBuildDto.Line line(BuildItem item) {
        Product p = item.getProduct();
        return new SavedBuildDto.Line(p.getId(), p.getSku(), p.getName(), p.getProductType(), item.getQuantity(),
                p.getPrice(), lineTotal(item), isSold(p));
    }

    private static BigDecimal lineTotal(BuildItem item) {
        return item.getProduct().getPrice().multiply(BigDecimal.valueOf(item.getQuantity()));
    }

    private static boolean isSold(Product product) {
        return Boolean.TRUE.equals(product.getActive());
    }
}
