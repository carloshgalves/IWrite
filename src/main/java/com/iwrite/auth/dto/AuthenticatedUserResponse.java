package com.iwrite.auth.dto;

/**
 * Session payload for {@code /api/auth/login} and {@code /api/auth/me}.
 *
 * <p>Carries no raw userId or tenantId. draftScope is an opaque device-storage namespace,
 * never accepted as identity, workspace selection or authorization by any endpoint.
 */
public record AuthenticatedUserResponse(User user, ActiveWorkspace activeWorkspace, String draftScope) {

    public record User(String displayName, String email) {
    }

    public record ActiveWorkspace(String name, String role) {
    }
}
