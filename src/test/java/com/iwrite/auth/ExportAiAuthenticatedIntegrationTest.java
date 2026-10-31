package com.iwrite.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.iwrite.book.entity.Book;
import com.iwrite.book.entity.BookCollaborator;
import com.iwrite.book.entity.BookRole;
import com.iwrite.chapter.entity.Chapter;
import com.iwrite.llm.gateway.LlmCallResult;
import com.iwrite.scene.ai.WritingAssistant;
import com.iwrite.scene.dto.SceneAnalysisResponse;
import com.iwrite.scene.entity.Scene;
import com.iwrite.section.entity.BookSection;
import com.iwrite.support.TestDatabaseInitializer;
import com.iwrite.tenant.entity.Tenant;
import com.iwrite.tenant.entity.TenantMembership;
import com.iwrite.tenant.entity.TenantMembershipRole;
import com.iwrite.tenant.repository.TenantRepository;
import com.iwrite.user.entity.User;
import com.iwrite.user.entity.UserCredential;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Real login, session, CSRF and persisted Book Role checks for portable exports and AI. */
@SpringBootTest
@AutoConfigureMockMvc
class ExportAiAuthenticatedIntegrationTest {

    private static final String PASSWORD = "senha-de-demonstracao-A1";

    @DynamicPropertySource
    static void testDatasourceProperties(DynamicPropertyRegistry registry) {
        TestDatabaseInitializer.prepareDatabase();
        registry.add("spring.datasource.url", TestDatabaseInitializer::testDbUrl);
        registry.add("spring.datasource.username", TestDatabaseInitializer::username);
        registry.add("spring.datasource.password", TestDatabaseInitializer::password);
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "4");
        // The point of this suite: identity comes from the session, never from a configured id.
        registry.add("iwrite.current-user.development.enabled", () -> "false");
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired PasswordEncoder passwordEncoder;
    @Autowired TenantRepository tenantRepository;
    @PersistenceContext EntityManager entityManager;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    private <T> T inTransaction(java.util.function.Supplier<T> operation) {
        return new org.springframework.transaction.support.TransactionTemplate(transactionManager)
                .execute(status -> operation.get());
    }
    @MockitoBean WritingAssistant assistant;

    @ParameterizedTest @EnumSource(BookRole.class)
    void authenticatedRoleCannotBypassCapabilitiesThroughFormatsOrLegacyAliases(BookRole role) throws Exception {
        String email = "collaborator-"+UUID.randomUUID()+"@iwrite.local";
        var fixture = inTransaction(() -> {
            UUID tenantId = createTenant("Synthetic workspace");
            UUID ownerId = createUser("owner-"+UUID.randomUUID()+"@iwrite.local", "Owner");
            addMembership(ownerId, tenantId);
            UUID userId = createUser(email, "Collaborator");
            addMembership(userId, tenantId);
            Book book = new Book();
            book.setTenant(entityManager.getReference(Tenant.class, tenantId));
            book.setOwner(entityManager.getReference(User.class, ownerId));
            book.setTitle("Synthetic private title");
            entityManager.persist(book);
            BookCollaborator collaborator = new BookCollaborator();
            collaborator.setTenant(book.getTenant()); collaborator.setBook(book);
            collaborator.setUser(entityManager.getReference(User.class, userId));
            collaborator.setCreatedBy(book.getOwner()); collaborator.setRole(role);
            entityManager.persist(collaborator);
            BookSection section = new BookSection(); section.setBook(book); section.setTitle("Part"); section.setSortOrder(0);
            entityManager.persist(section);
            Chapter chapter = new Chapter(); chapter.setBook(book); chapter.setSection(section); chapter.setTitle("Chapter"); chapter.setSortOrder(0);
            entityManager.persist(chapter);
            Scene scene = new Scene(); scene.setBook(book); scene.setChapter(chapter); scene.setTitle("Scene"); scene.setSortOrder(0);
            scene.setContentText("synthetic manuscript canary"); entityManager.persist(scene);
            entityManager.flush();
            return new Fixture(book, scene, collaborator);
        });
        Book book = fixture.book();
        Scene scene = fixture.scene();
        BookCollaborator collaborator = fixture.collaborator();
        MockHttpSession session = login(email);
        int exportStatus = role == BookRole.AUTHOR || role == BookRole.LEGACY_COLLABORATOR ? 200 : 404;
        for (String target : List.of("manuscript", "notebook")) {
            for (String format : List.of("txt", "md", "docx")) {
                var response = mockMvc.perform(get("/api/books/{id}/exports/{target}", book.getId(), target)
                        .param("format", format).session(session)).andExpect(status().is(exportStatus)).andReturn().getResponse();
                if (exportStatus == 404) assertThat(response.getContentAsString()).doesNotContain("synthetic manuscript canary", "Synthetic private title");
            }
        }
        for (String alias : List.of("markdown", "docx"))
            mockMvc.perform(get("/api/books/{id}/export/{alias}", book.getId(), alias).session(session)).andExpect(status().is(exportStatus));
        if (role != BookRole.READER) {
            when(assistant.provider()).thenReturn("openai"); when(assistant.model()).thenReturn("gpt-4o-mini");
            when(assistant.analyzeScene(any())).thenReturn(LlmCallResult.of(new SceneAnalysisResponse("Summary", "tone", "pace", List.of(), List.of(), List.of())));
        }
        mockMvc.perform(withCsrf(post("/api/scenes/{id}/ai-analysis", scene.getId())).session(session))
                .andExpect(status().is(role == BookRole.READER ? 404 : 200));
        if (role == BookRole.READER) verifyNoInteractions(assistant);
        else verify(assistant).analyzeScene(any());
        inTransaction(() -> { entityManager.remove(entityManager.merge(collaborator)); entityManager.flush(); return null; });
        mockMvc.perform(get("/api/books/{id}/exports/manuscript", book.getId()).session(session)).andExpect(status().isNotFound());
        mockMvc.perform(withCsrf(post("/api/scenes/{id}/ai-analysis", scene.getId())).session(session)).andExpect(status().isNotFound());
        if (role == BookRole.READER) verifyNoInteractions(assistant);
        else verify(assistant).analyzeScene(any());
    }

    private record Fixture(Book book, Scene scene, BookCollaborator collaborator) {}

    private MockHttpSession login(String email) throws Exception {
        MvcResult result = attemptLogin(email, PASSWORD).andExpect(status().isOk()).andReturn();
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        assertThat(session).isNotNull();
        return session;
    }

    private ResultActions attemptLogin(String email, String password) throws Exception {
        return mockMvc.perform(withCsrf(post("/api/auth/login"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("email", email, "password", password))));
    }

    /** Browser side of the double-submit contract: same value as cookie and as header. */
    private MockHttpServletRequestBuilder withCsrf(MockHttpServletRequestBuilder request) throws Exception {
        Cookie token = mockMvc.perform(get("/api/auth/csrf"))
                .andExpect(status().isNoContent())
                .andReturn()
                .getResponse()
                .getCookie("XSRF-TOKEN");
        assertThat(token).isNotNull();
        return request.cookie(token).header("X-XSRF-TOKEN", token.getValue());
    }

    private UUID createTenant(String name) {
        Tenant tenant = new Tenant();
        tenant.setName(name);
        tenant.setDefaultTimeZoneId("America/Sao_Paulo");
        return tenantRepository.save(tenant).getId();
    }

    private UUID createUser(String email, String displayName) {
        User user = new User();
        user.setDisplayName(displayName);
        user.setEmail(email);
        user.setTimeZoneId("America/Sao_Paulo");
        entityManager.persist(user);

        UserCredential credential = new UserCredential();
        credential.setUserId(user.getId());
        credential.setPasswordHash(passwordEncoder.encode(PASSWORD));
        entityManager.persist(credential);
        entityManager.flush();
        return user.getId();
    }

    private void addMembership(UUID userId, UUID tenantId) {
        TenantMembership membership = new TenantMembership();
        membership.setTenant(entityManager.getReference(Tenant.class, tenantId));
        membership.setUser(entityManager.getReference(User.class, userId));
        membership.setRole(TenantMembershipRole.OWNER);
        entityManager.persist(membership);
        entityManager.flush();
    }
}
