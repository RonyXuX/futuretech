package com.futuretech.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import com.futuretech.entity.SavedBuild;
import com.futuretech.entity.enums.BuildVisibility;

public interface SavedBuildRepository extends JpaRepository<SavedBuild, Long> {

    // id breaks ties between builds saved in the same instant
    @EntityGraph(attributePaths = {"items", "items.product"})
    List<SavedBuild> findByUserIdOrderByCreatedAtDescIdDesc(Long userId);

    // Someone else's build looks exactly like a missing one, so ids can't be probed
    @EntityGraph(attributePaths = {"items", "items.product"})
    Optional<SavedBuild> findByIdAndUserId(Long id, Long userId);

    long countByUserId(Long userId);

    // ---------- ForgeAI Models: shared builds, open to everyone ----------

    /**
     * Step 1 of a page of shared builds: only the ids. Paging a query that also fetches the items would
     * page in memory, so the builds with their parts are loaded in step 2 (findWithPartsByIdIn).
     */
    @Query(value = "SELECT b.id FROM SavedBuild b WHERE b.visibility <> :hidden",
            countQuery = "SELECT count(b) FROM SavedBuild b WHERE b.visibility <> :hidden")
    Page<Long> findIdsByVisibilityNot(BuildVisibility hidden, Pageable pageable);

    @EntityGraph(attributePaths = {"user", "items", "items.product"})
    List<SavedBuild> findWithPartsByIdIn(Collection<Long> ids);

    // A private build looks exactly like a missing one
    @EntityGraph(attributePaths = {"user", "items", "items.product"})
    Optional<SavedBuild> findByIdAndVisibilityNot(Long id, BuildVisibility hidden);
}
