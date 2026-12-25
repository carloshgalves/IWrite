package com.iwrite.auth.dto;

import com.iwrite.common.validation.NotBlankText;

/**
 * Structural validation only (blank fields). Email format is checked in {@code RegistrationService}
 * *after* normalization — not here with {@code @Email} — because Bean Validation would run against
 * the raw, un-trimmed value and reject an address a user's browser padded with whitespace before
 * {@link EmailNormalizer} ever gets to trim it. Every other domain rule — password policy,
 * confirmation match, persona membership, IANA time zone — lives in the service too, matching the
 * project's convention of keeping domain validation in the service layer.
 *
 * <p>{@code passwordConfirmation} exists only to be checked against {@code password}; it is never
 * read again after that and never reaches persistence.
 */
public record RegisterRequest(
        @NotBlankText String displayName,
        @NotBlankText String email,
        @NotBlankText String password,
        @NotBlankText String passwordConfirmation,
        @NotBlankText String primaryPersona,
        @NotBlankText String timeZone,
        String invitationToken
) {
    public RegisterRequest(String displayName, String email, String password, String passwordConfirmation,
                           String primaryPersona, String timeZone) {
        this(displayName, email, password, passwordConfirmation, primaryPersona, timeZone, null);
    }

    @Override
    public String toString() {
        return "RegisterRequest[redacted]";
    }
}
