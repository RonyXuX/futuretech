package com.futuretech.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import com.futuretech.entity.SavedBuild;

public interface SavedBuildRepository extends JpaRepository<SavedBuild, Long> {

    // id breaks ties between builds saved in the same instant
    @EntityGraph(attributePaths = {"items", "items.product"})
    List<SavedBuild> findByUserIdOrderByCreatedAtDescIdDesc(Long userId);

    // Someone else's build looks exactly like a missing one, so ids can't be probed
    @EntityGraph(attributePaths = {"items", "items.product"})
    Optional<SavedBuild> findByIdAndUserId(Long id, Long userId);

    long countByUserId(Long userId);
}
