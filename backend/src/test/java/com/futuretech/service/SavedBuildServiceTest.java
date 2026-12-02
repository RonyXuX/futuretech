package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.futuretech.dto.build.SaveBuildRequest;
import com.futuretech.dto.build.SavedBuildDto;
import com.futuretech.dto.build.SavedBuildSummaryDto;
import com.futuretech.dto.forge.BuildCheckRequest.Item;
import com.futuretech.dto.forge.CompatibilityReport;
import com.futuretech.entity.BuildItem;
import com.futuretech.entity.Product;
import com.futuretech.entity.SavedBuild;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.BuildSource;
import com.futuretech.entity.enums.BuildVisibility;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.ConflictException;
import com.futuretech.exception.InvalidInputException;
import com.futuretech.exception.ResourceNotFoundException;
import com.futuretech.repository.ProductRepository;
import com.futuretech.repository.SavedBuildRepository;
import com.futuretech.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class SavedBuildServiceTest {

    private static final Long USER_ID = 5L;

    @Mock private SavedBuildRepository buildRepository;
    @Mock private UserRepository userRepository;
    @Mock private ProductRepository productRepository;
    @Mock private CompatibilityService compatibilityService;

    @InjectMocks
    private SavedBuildService service;

    private Product cpu;    // 300.00, sold
    private Product ram;    // 100.00, sold
    private Product oldGpu; // 500.00, hidden by an admin after the build was saved

    @BeforeEach
    void setUp() {
        cpu = product(1L, ProductType.CPU, "300.00", true);
        ram = product(2L, ProductType.RAM, "100.00", true);
        oldGpu = product(3L, ProductType.GPU, "500.00", false);
    }

    // ---------- save ----------

    @Test
    void save_createsAManualBuild_andMergesTheSamePartTwice() {
        when(buildRepository.countByUserId(USER_ID)).thenReturn(0L);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user()));
        givenProducts(cpu, ram);
        when(compatibilityService.check(any())).thenReturn(report());

        SavedBuildDto result = service.saveBuild(USER_ID,
                request("  My gaming PC ", " ", new Item(1L, 1), new Item(2L, 1), new Item(2L, 1)));

        ArgumentCaptor<SavedBuild> saved = ArgumentCaptor.forClass(SavedBuild.class);
        verify(buildRepository).save(saved.capture());
        SavedBuild build = saved.getValue();
        assertThat(build.getName()).isEqualTo("My gaming PC");
        assertThat(build.getUseCase()).isNull();   // blank becomes null
        assertThat(build.getSource()).isEqualTo(BuildSource.MANUAL);
        assertThat(build.getItems()).extracting(i -> i.getProduct().getId(), BuildItem::getQuantity)
                .containsExactly(tuple(1L, 1), tuple(2L, 2));
        assertThat(result.report()).isNotNull();
    }

    @Test
    void save_aForgeAiSuggestion_keepsTheAiLabel() {
        when(buildRepository.countByUserId(USER_ID)).thenReturn(0L);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user()));
        givenProducts(cpu);
        when(compatibilityService.check(any())).thenReturn(report());

        service.saveBuild(USER_ID, new SaveBuildRequest("ForgeAI pick", "gaming", null,
                List.of(new Item(1L, 1)), BuildSource.AI, null));

        ArgumentCaptor<SavedBuild> saved = ArgumentCaptor.forClass(SavedBuild.class);
        verify(buildRepository).save(saved.capture());
        assertThat(saved.getValue().getSource()).isEqualTo(BuildSource.AI);
    }

    @Test
    void save_atTheLimit_isRefusedBeforeAnyCheck() {
        when(buildRepository.countByUserId(USER_ID)).thenReturn((long) SavedBuildService.MAX_BUILDS_PER_USER);
        SaveBuildRequest request = request("One more", null, new Item(1L, 1));

        assertThatThrownBy(() -> service.saveBuild(USER_ID, request))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("20");
        verifyNoInteractions(compatibilityService);
        verify(buildRepository, never()).save(any());
    }

    @Test
    void save_badParts_areRejectedByTheSameCheckAsTheBuilder() {
        when(buildRepository.countByUserId(USER_ID)).thenReturn(0L);
        when(compatibilityService.check(any())).thenThrow(new InvalidInputException("items", "A build can have only one CPU."));
        SaveBuildRequest request = request("Two CPUs", null, new Item(1L, 1), new Item(9L, 1));

        assertThatThrownBy(() -> service.saveBuild(USER_ID, request)).isInstanceOf(InvalidInputException.class);
        verify(buildRepository, never()).save(any());
    }

    // ---------- read ----------

    @Test
    void list_totalsCountOnlyPartsThatAreStillSold() {
        SavedBuild build = build(10L, BuildSource.MANUAL, item(cpu, 1), item(ram, 2), item(oldGpu, 1));
        when(buildRepository.findByUserIdOrderByCreatedAtDescIdDesc(USER_ID)).thenReturn(List.of(build));

        SavedBuildSummaryDto summary = service.getMyBuilds(USER_ID).getFirst();

        assertThat(summary.partCount()).isEqualTo(4);                  // 1 + 2 + 1
        assertThat(summary.totalPrice()).isEqualByComparingTo("500.00");  // 300 + 2 x 100, hidden GPU left out
    }

    @Test
    void detail_hiddenPart_isMarkedUnavailable_andLeftOutOfTheCheck() {
        SavedBuild build = build(10L, BuildSource.MANUAL, item(cpu, 1), item(oldGpu, 1));
        when(buildRepository.findByIdAndUserId(10L, USER_ID)).thenReturn(Optional.of(build));
        when(compatibilityService.check(any())).thenReturn(report());

        SavedBuildDto result = service.getMyBuild(USER_ID, 10L);

        assertThat(result.items()).extracting(SavedBuildDto.Line::productId, SavedBuildDto.Line::available)
                .containsExactly(tuple(1L, true), tuple(3L, false));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Item>> checked = ArgumentCaptor.forClass(List.class);
        verify(compatibilityService).check(checked.capture());
        assertThat(checked.getValue()).extracting(Item::productId).containsExactly(1L);
    }

    @Test
    void detail_someoneElsesBuild_looksLikeItDoesNotExist() {
        when(buildRepository.findByIdAndUserId(10L, USER_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getMyBuild(USER_ID, 10L))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessage("Build 10 not found");
    }

    // ---------- update ----------

    @Test
    void update_replacesThePartsAfterDeletingTheOldRows_andKeepsTheSource() {
        SavedBuild build = build(10L, BuildSource.AI, item(cpu, 1), item(ram, 1));
        when(buildRepository.findByIdAndUserId(10L, USER_ID)).thenReturn(Optional.of(build));
        givenProducts(cpu, ram);
        when(compatibilityService.check(any())).thenReturn(report());

        service.updateBuild(USER_ID, 10L, request("Renamed", "gaming", new Item(1L, 1), new Item(2L, 2)));

        assertThat(build.getName()).isEqualTo("Renamed");
        assertThat(build.getUseCase()).isEqualTo("gaming");
        assertThat(build.getSource()).isEqualTo(BuildSource.AI);
        assertThat(build.getItems()).extracting(BuildItem::getQuantity).containsExactly(1, 2);
        // the flush must come before the new rows are loaded and added (UNIQUE build_id + product_id)
        InOrder order = inOrder(buildRepository, productRepository);
        order.verify(buildRepository).flush();
        order.verify(productRepository).findAllById(any());
    }

    @Test
    void update_someoneElsesBuild_isNotFound() {
        when(buildRepository.findByIdAndUserId(10L, USER_ID)).thenReturn(Optional.empty());
        SaveBuildRequest request = request("x", null, new Item(1L, 1));

        assertThatThrownBy(() -> service.updateBuild(USER_ID, 10L, request))
                .isInstanceOf(ResourceNotFoundException.class);
        verifyNoInteractions(compatibilityService);
    }

    // ---------- sharing in the shop (ForgeAI Models) ----------

    @Test
    void save_isPrivate_unlessTheOwnerSharesIt() {
        when(buildRepository.countByUserId(USER_ID)).thenReturn(0L);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user()));
        givenProducts(cpu);
        when(compatibilityService.check(any())).thenReturn(report());

        service.saveBuild(USER_ID, request("Draft", null, new Item(1L, 1)));

        ArgumentCaptor<SavedBuild> saved = ArgumentCaptor.forClass(SavedBuild.class);
        verify(buildRepository).save(saved.capture());
        assertThat(saved.getValue().getVisibility()).isEqualTo(BuildVisibility.PRIVATE);
        assertThat(saved.getValue().getSharedAt()).isNull();
    }

    @Test
    void save_aCompleteCompatibleBuild_canBeSharedWithTheOwnersName() {
        when(buildRepository.countByUserId(USER_ID)).thenReturn(0L);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user()));
        givenProducts(cpu);
        when(compatibilityService.check(any())).thenReturn(completeReport());

        SavedBuildDto result = service.saveBuild(USER_ID, shared("Show-off", BuildVisibility.NAMED));

        ArgumentCaptor<SavedBuild> saved = ArgumentCaptor.forClass(SavedBuild.class);
        verify(buildRepository).save(saved.capture());
        assertThat(saved.getValue().getVisibility()).isEqualTo(BuildVisibility.NAMED);
        assertThat(saved.getValue().getSharedAt()).isNotNull();
        assertThat(result.visibility()).isEqualTo(BuildVisibility.NAMED);
    }

    @Test
    void anIncompleteOrIncompatibleBuild_cannotBeShared() {
        when(buildRepository.countByUserId(USER_ID)).thenReturn(0L);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user()));
        when(compatibilityService.check(any())).thenReturn(report());   // compatible but not complete
        SaveBuildRequest request = shared("Half a PC", BuildVisibility.ANONYMOUS);

        assertThatThrownBy(() -> service.saveBuild(USER_ID, request))
                .isInstanceOfSatisfying(InvalidInputException.class,
                        e -> assertThat(e.getField()).isEqualTo("visibility"));
        verify(buildRepository, never()).save(any());
    }

    @Test
    void update_withoutAVisibility_keepsItShared_butOnlyIfTheNewPartsStillWork() {
        SavedBuild build = build(10L, BuildSource.AI, item(cpu, 1));
        build.setVisibility(BuildVisibility.ANONYMOUS);
        when(buildRepository.findByIdAndUserId(10L, USER_ID)).thenReturn(Optional.of(build));
        when(compatibilityService.check(any())).thenReturn(report());   // the new parts make it incomplete
        SaveBuildRequest request = request("Changed", null, new Item(2L, 1));

        assertThatThrownBy(() -> service.updateBuild(USER_ID, 10L, request))
                .isInstanceOf(InvalidInputException.class);
    }

    @Test
    void update_makingItPrivate_takesItOutOfTheShop() {
        SavedBuild build = build(10L, BuildSource.AI, item(cpu, 1));
        build.setVisibility(BuildVisibility.NAMED);
        build.setSharedAt(LocalDateTime.now());
        when(buildRepository.findByIdAndUserId(10L, USER_ID)).thenReturn(Optional.of(build));
        givenProducts(cpu);
        when(compatibilityService.check(any())).thenReturn(report());

        service.updateBuild(USER_ID, 10L, new SaveBuildRequest("Mine again", null, null,
                new ArrayList<>(List.of(new Item(1L, 1))), null, BuildVisibility.PRIVATE));

        assertThat(build.getVisibility()).isEqualTo(BuildVisibility.PRIVATE);
        assertThat(build.getSharedAt()).isNull();
    }

    // ---------- delete ----------

    @Test
    void delete_ownBuild() {
        SavedBuild build = build(10L, BuildSource.MANUAL, item(cpu, 1));
        when(buildRepository.findByIdAndUserId(10L, USER_ID)).thenReturn(Optional.of(build));

        service.deleteBuild(USER_ID, 10L);

        verify(buildRepository).delete(build);
    }

    @Test
    void delete_someoneElsesBuild_isNotFound() {
        when(buildRepository.findByIdAndUserId(10L, USER_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.deleteBuild(USER_ID, 10L)).isInstanceOf(ResourceNotFoundException.class);
        verify(buildRepository, never()).delete(any());
    }

    // ---------- helpers ----------

    private void givenProducts(Product... products) {
        when(productRepository.findAllById(any())).thenAnswer(call -> {
            Collection<Long> ids = call.getArgument(0);
            return List.of(products).stream().filter(p -> ids.contains(p.getId())).toList();
        });
    }

    private static SaveBuildRequest request(String name, String useCase, Item... items) {
        return new SaveBuildRequest(name, useCase, null, new ArrayList<>(List.of(items)), null, null);
    }

    private static SaveBuildRequest shared(String name, BuildVisibility visibility) {
        return new SaveBuildRequest(name, null, null, new ArrayList<>(List.of(new Item(1L, 1))), null, visibility);
    }

    private static CompatibilityReport report() {
        return new CompatibilityReport(true, false, List.of(), List.of(), List.of(), null, BigDecimal.ZERO);
    }

    private static CompatibilityReport completeReport() {
        return new CompatibilityReport(true, true, List.of(), List.of(), List.of(), 400, BigDecimal.ZERO);
    }

    private static User user() {
        User user = new User();
        user.setId(USER_ID);
        return user;
    }

    private static SavedBuild build(Long id, BuildSource source, BuildItem... items) {
        SavedBuild build = new SavedBuild();
        build.setId(id);
        build.setUser(user());
        build.setName("Old name");
        build.setSource(source);
        for (BuildItem item : items) {
            build.addItem(item);
        }
        return build;
    }

    private static BuildItem item(Product product, int quantity) {
        BuildItem item = new BuildItem();
        item.setProduct(product);
        item.setQuantity(quantity);
        return item;
    }

    private static Product product(Long id, ProductType type, String price, boolean active) {
        Product p = new Product();
        p.setId(id);
        p.setSku("FT-TEST-" + id);
        p.setName(type + " " + id);
        p.setProductType(type);
        p.setPrice(new BigDecimal(price));
        p.setActive(active);
        return p;
    }
}
