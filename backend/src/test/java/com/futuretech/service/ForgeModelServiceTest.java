package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import com.futuretech.dto.PageResponse;
import com.futuretech.dto.build.ForgeModelSummaryDto;
import com.futuretech.entity.BuildItem;
import com.futuretech.entity.Product;
import com.futuretech.entity.SavedBuild;
import com.futuretech.entity.User;
import com.futuretech.entity.enums.BuildSource;
import com.futuretech.entity.enums.BuildVisibility;
import com.futuretech.entity.enums.ProductType;
import com.futuretech.exception.ResourceNotFoundException;
import com.futuretech.repository.SavedBuildRepository;

@ExtendWith(MockitoExtension.class)
class ForgeModelServiceTest {

    @Mock private SavedBuildRepository buildRepository;
    @Mock private SavedBuildService savedBuildService;
    @InjectMocks private ForgeModelService service;

    @Test
    void named_showsFirstNameAndLastInitial_never_theFullNameOrEmail() {
        assertThat(ForgeModelService.authorOf(build(1L, BuildVisibility.NAMED, "Sara", "Mansour"))).isEqualTo("Sara M.");
        assertThat(ForgeModelService.authorOf(build(2L, BuildVisibility.ANONYMOUS, "Omar", "Khalil")))
                .isEqualTo("a FutureTech customer");
    }

    @Test
    void theList_keepsTheNewestFirstOrderOfThePage_withPricesAndAvailability() {
        SavedBuild newer = build(7L, BuildVisibility.NAMED, "Sara", "Mansour", part("300.00", 5, true));
        SavedBuild older = build(3L, BuildVisibility.ANONYMOUS, "Omar", "Khalil", part("100.00", 0, true));
        when(buildRepository.findIdsByVisibilityNot(eq(BuildVisibility.PRIVATE), any()))
                .thenReturn(new PageImpl<>(List.of(7L, 3L), PageRequest.of(0, 12), 2));
        // the second query may answer in any order
        when(buildRepository.findWithPartsByIdIn(List.of(7L, 3L))).thenReturn(List.of(older, newer));

        PageResponse<ForgeModelSummaryDto> page = service.listModels(0, 12);

        assertThat(page.content()).extracting(ForgeModelSummaryDto::id).containsExactly(7L, 3L);
        assertThat(page.content().get(0).author()).isEqualTo("Sara M.");
        assertThat(page.content().get(0).totalPrice()).isEqualByComparingTo("300.00");
        assertThat(page.content().get(0).available()).isTrue();
        assertThat(page.content().get(1).available()).isFalse();   // a part is out of stock
        assertThat(page.totalElements()).isEqualTo(2);
    }

    @Test
    void aPrivateOrMissingBuild_isNotFound() {
        when(buildRepository.findByIdAndVisibilityNot(9L, BuildVisibility.PRIVATE)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getModel(9L)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void aHiddenPart_makesTheBuildUnavailable() {
        SavedBuild build = build(5L, BuildVisibility.ANONYMOUS, "Lina", "Haddad", part("300.00", 5, false));

        assertThat(SavedBuildService.canBeBoughtNow(build)).isFalse();
    }

    private static SavedBuild build(Long id, BuildVisibility visibility, String first, String last, BuildItem... items) {
        User owner = new User();
        owner.setFirstName(first);
        owner.setLastName(last);
        owner.setEmail(first.toLowerCase() + "@example.com");
        SavedBuild build = new SavedBuild();
        build.setId(id);
        build.setUser(owner);
        build.setName("Build " + id);
        build.setSource(BuildSource.AI);
        build.setVisibility(visibility);
        build.setSharedAt(LocalDateTime.now());
        for (BuildItem item : items) {
            build.addItem(item);
        }
        return build;
    }

    private static BuildItem part(String price, int stock, boolean sold) {
        Product product = new Product();
        product.setProductType(ProductType.CPU);
        product.setPrice(new BigDecimal(price));
        product.setStockQuantity(stock);
        product.setActive(sold);
        BuildItem item = new BuildItem();
        item.setProduct(product);
        item.setQuantity(1);
        return item;
    }
}
