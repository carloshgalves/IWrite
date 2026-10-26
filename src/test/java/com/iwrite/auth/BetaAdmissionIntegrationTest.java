package com.iwrite.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.iwrite.support.TestDatabaseInitializer;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationException;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(BetaAdmissionIntegrationTest.SessionFailure.class)
class BetaAdmissionIntegrationTest {
    private static final String PASSWORD = "synthetic-password-1";
    // Synthetic, never delivered outside this test.
    private static final String TOKEN = "a".repeat(43);
    private static final AtomicBoolean FAIL_SESSION = new AtomicBoolean();

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        TestDatabaseInitializer.prepareDatabase();
        registry.add("spring.datasource.url", TestDatabaseInitializer::testDbUrl);
        registry.add("spring.datasource.username", TestDatabaseInitializer::username);
        registry.add("spring.datasource.password", TestDatabaseInitializer::password);
        registry.add("iwrite.auth.registration-rate-limit.max-attempts-per-origin", () -> "1000");
        registry.add("iwrite.auth.login-rate-limit.max-attempts-per-origin", () -> "1000");
        registry.add("iwrite.auth.login-rate-limit.max-attempts-per-account", () -> "1000");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate transactions;
    private Cookie csrf;

    @BeforeEach
    void setup() throws Exception {
        reset();
        csrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse().getCookie("XSRF-TOKEN");
        assertThat(csrf).isNotNull();
    }

    @AfterEach
    void reset() {
        FAIL_SESSION.set(false);
        jdbc.update("DELETE FROM beta_admission_grants");
        jdbc.update("DELETE FROM beta_participants");
        jdbc.update("UPDATE beta_admission_policy SET registration_open = false WHERE id = 1");
    }

    @Test
    void registrationIsClosedByDefaultEvenWithDirectHttpAndValidCsrf() throws Exception {
        String email = email();
        grant(email, null);
        assertDenied(register(email, null));
        assertThat(count("users WHERE email = '" + email + "'")).isZero();
        assertThat(count("beta_participants")).isZero();
    }

    @Test
    void arbitraryIdentityRolesAndTenantCannotBypassAdmissionOrEnumerateAccounts() throws Exception {
        open();
        var body = body(email(), null);
        body.putAll(Map.of("tenantId", UUID.randomUUID(), "userId", UUID.randomUUID(),
                "role", "ADMIN", "admissionRequired", false, "slot", 1, "primaryPersona", "EDITOR"));
        assertDenied(submit(body));
        // No account lookup is exposed to an uninvited client, even for an existing email.
        String existing = jdbc.queryForObject("SELECT email FROM users ORDER BY id LIMIT 1", String.class);
        assertDenied(register(existing, null));
        grant(existing, null);
        assertDenied(register(existing, null));
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(body))).andExpect(status().isForbidden());
        mvc.perform(get("/api/beta/admissions")).andExpect(status().isUnauthorized());
        assertThat(count("beta_participants")).isZero();
    }

    @Test
    void normalizedAllowlistedEmailGetsAnIndependentWorkspaceAndRestorableSession() throws Exception {
        open();
        String email = email();
        grant(email, null);
        var request = body("  " + email.toUpperCase(java.util.Locale.ROOT) + "  ", null);
        request.put("tenantId", "00000000-0000-0000-0000-000000000001");
        request.put("userId", "00000000-0000-0000-0000-000000000002");
        request.put("role", "ADMIN");
        MvcResult result = submit(request);
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        assertThat(result.getResponse().getContentAsString()).contains(email).doesNotContain("userId", "tenantId", TOKEN);
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        assertThat(session).isNotNull();
        mvc.perform(get("/api/auth/me").session(session)).andExpect(status().isOk());
        var books = mvc.perform(get("/api/books").session(session)).andExpect(status().isOk()).andReturn();
        assertThat(books.getResponse().getContentAsString()).isEqualTo("[]");
        assertThat(count("beta_participants")).isEqualTo(1);
        assertThat(jdbc.queryForObject("""
                SELECT m.tenant_id::text FROM tenant_memberships m JOIN users u ON u.id = m.user_id
                WHERE u.email = ?
                """, String.class, email)).isNotEqualTo("00000000-0000-0000-0000-000000000001");
        assertThat(count("beta_admission_grants WHERE consumed_at IS NOT NULL")).isEqualTo(1);
        assertDenied(register(email, null));
        // Closing new admissions never invalidates an existing account's login/session.
        jdbc.update("UPDATE beta_admission_policy SET registration_open = false");
        mvc.perform(get("/api/auth/me").session(session)).andExpect(status().isOk());
        mvc.perform(post("/api/auth/login").cookie(csrf).header("X-XSRF-TOKEN", csrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("email", email, "password", PASSWORD))))
                .andExpect(status().isOk());
    }

    @Test
    void personalTokenRequiresMatchingEmailAndCannotBeReused() throws Exception {
        open();
        String email = email();
        grant(email, TOKEN);
        assertDenied(register(email, null));
        assertDenied(register(email, "b".repeat(43)));
        assertDenied(register(email, "a".repeat(10000)));
        assertDenied(register(email(), TOKEN));
        assertThat(register(email, TOKEN).getResponse().getStatus()).isEqualTo(200);
        assertDenied(register(email, TOKEN));
        assertDenied(register(email(), TOKEN));
        assertThat(jdbc.queryForObject("SELECT token_hash FROM beta_admission_grants WHERE email = ?", String.class, email))
                .isEqualTo(BetaAdmissionService.hashToken(TOKEN)).doesNotContain(TOKEN);
        assertThat(count("beta_participants")).isEqualTo(1);
    }

    @Test
    void expiredRevokedAndUnknownInvitationsHaveTheSameResponse() throws Exception {
        open();
        String expired = email();
        grant(expired, TOKEN);
        jdbc.update("UPDATE beta_admission_grants SET expires_at = clock_timestamp() - interval '1 second' WHERE email = ?", expired);
        assertDenied(register(expired, TOKEN));
        String revoked = email();
        grant(revoked, null);
        jdbc.update("UPDATE beta_admission_grants SET revoked_at = clock_timestamp() WHERE email = ?", revoked);
        assertDenied(register(revoked, null));
        assertDenied(register(email(), TOKEN));
        assertThat(count("beta_participants")).isZero();
    }

    @Test
    void failedSessionRollsBackAccountSeatAndTokenConsumptionThenAllowsRetry() throws Exception {
        open();
        String email = email();
        grant(email, TOKEN);
        long tenants = count("tenants");
        FAIL_SESSION.set(true);
        MvcResult failed = register(email, TOKEN);
        assertThat(failed.getResponse().getStatus()).isEqualTo(401);
        assertThat(failed.getRequest().getSession(false)).isNull();
        assertThat(count("users WHERE email = '" + email + "'")).isZero();
        assertThat(count("tenants")).isEqualTo(tenants);
        assertThat(count("beta_participants")).isZero();
        assertThat(count("beta_admission_grants WHERE consumed_at IS NOT NULL")).isZero();
        FAIL_SESSION.set(false);
        assertThat(register(email, TOKEN).getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    void twelveConcurrentAuthorizationsAdmitExactlyTen() throws Exception {
        open();
        List<String> emails = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            String email = email();
            grant(email, null);
            emails.add(email);
        }
        List<Integer> responses = race(emails, null);
        assertThat(responses).containsOnly(200, 403);
        assertThat(responses.stream().filter(code -> code == 200).count()).isEqualTo(10);
        assertThat(count("beta_participants")).isEqualTo(10);
        assertThat(count("beta_admission_grants WHERE consumed_at IS NOT NULL")).isEqualTo(10);
        String extra = email();
        grant(extra, null);
        assertDenied(register(extra, null));
    }

    @Test
    void concurrentReuseOfOneInvitationCreatesOnlyOneAccountAndOneSeat() throws Exception {
        open();
        String email = email();
        grant(email, TOKEN);
        assertThat(race(List.of(email, email), TOKEN)).containsExactlyInAnyOrder(200, 403);
        assertThat(count("beta_participants")).isEqualTo(1);
        assertThat(count("users WHERE email = '" + email + "'")).isEqualTo(1);
    }

    @Test
    void invitationExpiryIsRecheckedAfterWaitingForAnotherAdmission() throws Exception {
        open();
        String email = email();
        grant(email, null);
        try (var executor = Executors.newSingleThreadExecutor()) {
            var response = transactions.execute(tx -> {
                jdbc.queryForObject("SELECT id FROM beta_admission_policy WHERE id = 1 FOR UPDATE", Integer.class);
                var pending = executor.submit(() -> register(email, null));
                long deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
                while (true) {
                    // pg_stat_activity otherwise reuses the first snapshot for this entire
                    // transaction, so a first poll before the request blocks can never see it.
                    jdbc.execute("SELECT pg_stat_clear_snapshot()");
                    if (jdbc.queryForObject("""
                            SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'
                            AND query LIKE 'SELECT registration_open FROM beta_admission_policy%'
                            """, Integer.class) > 0) {
                        break;
                    }
                    if (System.nanoTime() > deadline) throw new AssertionError("Registration did not wait for the policy lock");
                    try { Thread.sleep(10); } catch (InterruptedException interrupted) { throw new AssertionError(interrupted); }
                }
                // This timestamp is AFTER the pending request's transaction start, but before its lock acquisition.
                jdbc.update("UPDATE beta_admission_grants SET expires_at = clock_timestamp() WHERE email = ?", email);
                return pending;
            });
            assertThat(response).isNotNull();
            assertDenied(response.get(20, TimeUnit.SECONDS));
            assertThat(count("beta_participants")).isZero();
        }
    }

    private List<Integer> race(List<String> emails, String token) throws Exception {
        try (var executor = Executors.newFixedThreadPool(emails.size())) {
            CountDownLatch ready = new CountDownLatch(emails.size());
            CountDownLatch go = new CountDownLatch(1);
            var results = emails.stream().map(email -> executor.submit(() -> {
                ready.countDown();
                if (!go.await(20, TimeUnit.SECONDS)) throw new AssertionError("Start barrier timed out");
                return register(email, token).getResponse().getStatus();
            })).toList();
            try {
                assertThat(ready.await(20, TimeUnit.SECONDS)).isTrue();
            } finally {
                go.countDown();
            }
            List<Integer> codes = new ArrayList<>();
            for (var result : results) codes.add(result.get(60, TimeUnit.SECONDS));
            return codes;
        }
    }

    private void open() { jdbc.update("UPDATE beta_admission_policy SET registration_open = true WHERE id = 1"); }
    private String email() { return "beta-" + UUID.randomUUID() + "@example.test"; }
    private long count(String table) { return jdbc.queryForObject("SELECT count(*) FROM " + table, Long.class); }
    private void grant(String email, String token) {
        jdbc.update("INSERT INTO beta_admission_grants (email, token_hash, expires_at) VALUES (?, ?, clock_timestamp() + interval '1 hour')",
                email, token == null ? null : BetaAdmissionService.hashToken(token));
    }
    private Map<String, Object> body(String email, String token) {
        var body = new HashMap<String, Object>(Map.of("displayName", "Autora Beta", "email", email,
                "password", PASSWORD, "passwordConfirmation", PASSWORD, "primaryPersona", "WRITER", "timeZone", "America/Fortaleza"));
        if (token != null) body.put("invitationToken", token);
        return body;
    }
    private MvcResult register(String email, String token) throws Exception { return submit(body(email, token)); }
    private MvcResult submit(Map<String, Object> body) throws Exception {
        return mvc.perform(post("/api/auth/register").cookie(csrf).header("X-XSRF-TOKEN", csrf.getValue())
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body))).andReturn();
    }
    private void assertDenied(MvcResult result) throws Exception {
        assertThat(result.getResponse().getStatus()).isEqualTo(403);
        var response = mapper.readTree(result.getResponse().getContentAsString());
        assertThat(response.path("messages").get(0).asText()).isEqualTo(AdmissionDeniedException.MESSAGE);
        assertThat(result.getRequest().getSession(false)).isNull();
    }

    @TestConfiguration
    static class SessionFailure {
        @Bean @Primary
        SessionAuthenticationStrategy betaSessionStrategy() {
            var delegate = new ChangeSessionIdAuthenticationStrategy();
            return (authentication, request, response) -> {
                if (FAIL_SESSION.get()) throw new SessionAuthenticationException("Synthetic session failure");
                delegate.onAuthentication(authentication, request, response);
            };
        }
    }
}
