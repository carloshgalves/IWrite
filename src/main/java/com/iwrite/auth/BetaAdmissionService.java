package com.iwrite.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

/** Serializes admission across instances, in the account/session transaction's own connection. */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class BetaAdmissionService {
    private final JdbcTemplate jdbc;
    private final boolean required;

    public BetaAdmissionService(JdbcTemplate jdbc,
            @Value("${iwrite.auth.beta-admission.required:true}") boolean required, Environment environment) {
        if (!required && environment.acceptsProfiles(Profiles.of("beta"))) {
            throw new IllegalStateException("The beta profile requires restricted admission");
        }
        this.jdbc = jdbc;
        this.required = required;
    }

    /** The lock remains held through credential creation, authentication, session, and commit. */
    public Integer authorize(String email, String token) {
        if (!required) {
            return null; // Explicit opt-out for local development and legacy contract tests only.
        }
        var policy = jdbc.queryForList("SELECT registration_open FROM beta_admission_policy WHERE id = 1 FOR UPDATE", Boolean.class);
        if (policy.size() != 1 || !policy.getFirst()) {
            throw new AdmissionDeniedException();
        }
        String hash = null;
        if (token != null && !token.isEmpty()) {
            if (!token.matches("[A-Za-z0-9_-]{43}")) {
                throw new AdmissionDeniedException();
            }
            hash = hashToken(token);
        }
        // clock_timestamp observes time AFTER lock waits, unlike transaction-start now().
        var grants = jdbc.queryForList("""
                SELECT email FROM beta_admission_grants
                WHERE email = ? AND consumed_at IS NULL AND revoked_at IS NULL
                  AND expires_at > clock_timestamp()
                  AND (token_hash IS NULL OR token_hash = ?)
                FOR UPDATE
                """, String.class, email, hash);
        if (grants.isEmpty()) {
            throw new AdmissionDeniedException();
        }
        var slots = jdbc.queryForList("""
                SELECT n FROM generate_series(1, 10) n
                WHERE NOT EXISTS (SELECT 1 FROM beta_participants p WHERE p.slot = n)
                ORDER BY n LIMIT 1
                """, Integer.class);
        if (slots.isEmpty()) {
            throw new AdmissionDeniedException();
        }
        return slots.getFirst();
    }

    public void consume(String email, UUID userId, Integer slot) {
        if (slot == null) {
            return;
        }
        jdbc.update("INSERT INTO beta_participants (slot, user_id) VALUES (?, ?)", slot, userId);
        int updated = jdbc.update("""
                UPDATE beta_admission_grants SET consumed_at = clock_timestamp(), participant_slot = ?
                WHERE email = ? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > clock_timestamp()
                """, slot, email);
        if (updated != 1) {
            throw new AdmissionDeniedException();
        }
    }

    public boolean required() {
        return required;
    }

    static String hashToken(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is unavailable");
        }
    }
}
