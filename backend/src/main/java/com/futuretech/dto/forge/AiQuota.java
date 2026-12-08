package com.futuretech.dto.forge;

/**
 * GET /api/forge/quota: how many ForgeAI requests (recommend and advise) the customer has left this hour.
 *
 * @param resetsInSeconds when the hour that counts them ends; null when no request was made in it yet
 */
public record AiQuota(int limit, int remaining, Long resetsInSeconds) {
}
