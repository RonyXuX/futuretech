package com.futuretech.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.futuretech.entity.User;
import com.futuretech.entity.enums.Role;

public interface UserRepository extends JpaRepository<User, Long>, JpaSpecificationExecutor<User> {

    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    /** One atomic UPDATE: reading, adding and saving in Java could lose points when two orders finish at once. */
    @Modifying
    @Query("UPDATE User u SET u.pointsBalance = u.pointsBalance + :delta WHERE u.id = :userId")
    int addPoints(@Param("userId") Long userId, @Param("delta") int delta);

    /**
     * The balance as it is in the database now (not the possibly stale loaded User), and the user row
     * stays locked until the transaction ends, so an admin adjustment can't change it in between.
     */
    @Query(value = "SELECT points_balance FROM users WHERE id = :userId FOR UPDATE", nativeQuery = true)
    int lockPointsBalance(@Param("userId") Long userId);

    /**
     * Like addPoints, but changes nothing (returns 0) if the balance would go below 0. The check is in
     * the same UPDATE, so two admins taking points at once can't both pass it.
     * clearAutomatically: the User already loaded in this transaction would otherwise keep the old balance.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE User u SET u.pointsBalance = u.pointsBalance + :delta "
            + "WHERE u.id = :userId AND u.pointsBalance + :delta >= 0")
    int addPointsIfNotNegative(@Param("userId") Long userId, @Param("delta") int delta);

    long countByRole(Role role);

    /** Points customers hold right now (earned, not yet spent): money the store still owes them (100 points = $1). */
    @Query("SELECT COALESCE(SUM(u.pointsBalance), 0) FROM User u WHERE u.role = :role")
    long sumPointsBalance(@Param("role") Role role);

    /** The staff list: a store has a handful of employees, so it isn't paged. */
    List<User> findByRoleOrderByCreatedAtDescIdDesc(Role role);
}
