package com.iwrite.recovery;

import com.iwrite.book.service.BookAccessService;
import com.iwrite.common.exception.ResourceNotFoundException;
import com.iwrite.support.SwitchableCurrentUserProvider;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.ZoneId;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

@SpringBootTest
@Import(RecoveryAuthorizationTest.IdentityConfig.class)
@EnabledIfEnvironmentVariable(named = "IWRITE_RECOVERY_FLYWAY", matches = "authorization")
class RecoveryAuthorizationTest {
    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) throws Exception {
        String url = RecoveryFlywayTest.guardDatabase();
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> "postgres");
        registry.add("spring.datasource.password", () -> "");
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "2");
        registry.add("spring.flyway.enabled", () -> "false");
    }

    @Autowired BookAccessService access;
    @Autowired SwitchableCurrentUserProvider identity;

    @Test
    void restoredAuthorsCanAccessOnlyTheirOwnBooks() {
        UUID aUser = UUID.fromString("10000000-0000-0000-0000-000000000002");
        UUID bUser = UUID.fromString("20000000-0000-0000-0000-000000000002");
        UUID aWorkspace = UUID.fromString("10000000-0000-0000-0000-000000000001");
        UUID bWorkspace = UUID.fromString("20000000-0000-0000-0000-000000000001");
        UUID aBook = UUID.fromString("10000000-0000-0000-0000-000000000004");
        UUID bBook = UUID.fromString("20000000-0000-0000-0000-000000000004");
        identity.switchTo(aUser, aWorkspace, ZoneId.of("UTC"));
        assertDoesNotThrow(() -> access.requireBookReadAccess(aBook));
        assertThrows(ResourceNotFoundException.class, () -> access.requireBookReadAccess(bBook));
        identity.switchTo(bUser, bWorkspace, ZoneId.of("UTC"));
        assertDoesNotThrow(() -> access.requireBookReadAccess(bBook));
        assertThrows(ResourceNotFoundException.class, () -> access.requireBookReadAccess(aBook));
    }

    @TestConfiguration
    static class IdentityConfig {
        @Bean @Primary SwitchableCurrentUserProvider identity() { return new SwitchableCurrentUserProvider(); }
    }
}
