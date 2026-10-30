package com.iwrite.export;

import com.iwrite.book.entity.Book;
import com.iwrite.book.entity.BookCollaborator;
import com.iwrite.book.entity.BookRole;
import com.iwrite.book.repository.BookCollaboratorRepository;
import com.iwrite.common.exception.ResourceNotFoundException;
import com.iwrite.export.service.BookExportService;
import com.iwrite.scene.ai.WritingAssistant;
import com.iwrite.scene.dto.SceneAnalysisRequest;
import com.iwrite.scene.dto.SceneAnalysisResponse;
import com.iwrite.scene.service.SceneAnalysisService;
import com.iwrite.scene.entity.SceneStatus;
import com.iwrite.llm.gateway.LlmCallResult;
import com.iwrite.mcp.IwriteMcpTools;
import com.iwrite.mcp.McpLoopbackGuard;
import com.iwrite.mcp.McpToolException;
import com.iwrite.support.PostgresIntegrationTest;
import com.iwrite.support.SwitchableCurrentUserProvider;
import com.iwrite.tenant.entity.Tenant;
import com.iwrite.tenant.entity.TenantMembership;
import com.iwrite.tenant.entity.TenantMembershipRole;
import com.iwrite.tenant.repository.TenantRepository;
import com.iwrite.user.entity.User;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import static com.iwrite.support.SwitchableCurrentUserProvider.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.any;

@Import(ExportAiCapabilityIntegrationTest.CurrentUserTestConfiguration.class)
@TestPropertySource(properties = {"spring.ai.mcp.server.enabled=true", "iwrite.mcp.scene-analysis.max-per-window=100"})
@org.springframework.transaction.annotation.Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
class ExportAiCapabilityIntegrationTest extends PostgresIntegrationTest {
    @Autowired BookExportService exports;
    @Autowired SceneAnalysisService analysis;
    @Autowired IwriteMcpTools tools;
    @Autowired BookCollaboratorRepository collaboratorRepository;
    @Autowired TenantRepository tenantRepository;
    @Autowired SwitchableCurrentUserProvider currentUserProvider;
    @PersistenceContext EntityManager entityManager;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    private <T> T inTransaction(java.util.function.Supplier<T> operation) {
        return new org.springframework.transaction.support.TransactionTemplate(transactionManager)
                .execute(status -> operation.get());
    }
    @MockitoBean WritingAssistant assistant;

    @MockitoBean McpLoopbackGuard loopbackGuard;

    @AfterEach void resetIdentity() { currentUserProvider.reset(); }

    @Test void ownerRetainsExportsAndAnalysis() {
        var world = world();
        assertExports(world.bookId(), true);
        assertAnalysis(world.sceneId(), true);
    }

    @ParameterizedTest @EnumSource(BookRole.class)
    void bookRoleMatrixAppliesToExportsAliasesFilenamesAndMcp(BookRole role) {
        var world = world();
        UUID member = grantRole(world.bookId(), role);
        switchTo(member);
        assertExports(world.bookId(), role == BookRole.AUTHOR || role == BookRole.LEGACY_COLLABORATOR);
        assertAnalysis(world.sceneId(), role != BookRole.READER);
    }

    @Test void unrelatedBookNoRoleForeignWorkspaceAndUnknownResourcesAreNotEnumerable() {
        var world = world();
        var unrelated = createBook("Unrelated book");
        UUID author = grantRole(unrelated.id(), BookRole.AUTHOR);
        switchTo(author);
        assertDenied(world);
        var unknown = new World(UUID.randomUUID(), UUID.randomUUID());
        assertDenied(unknown);
        currentUserProvider.reset();
        UUID stranger = createMember(DEFAULT_TENANT_ID, "No role", "no-role-"+UUID.randomUUID()+"@iwrite.local");
        switchTo(stranger);
        assertDenied(world);
        currentUserProvider.reset();
        var foreign = createForeignIdentity();
        switchTo(foreign.userId(), foreign.tenantId());
        assertDenied(world);
        verifyNoInteractions(assistant);
    }

    @Test void revocationClosesAnAlreadyUsedSessionBeforePromptOrProvider() {
        var world = world();
        UUID member = grantRole(world.bookId(), BookRole.AUTHOR);
        switchTo(member);
        assertExports(world.bookId(), true);
        currentUserProvider.reset();
        inTransaction(() -> {
            collaboratorRepository.delete(collaboratorRepository.findByBook_IdAndTenant_IdAndUser_Id(
                    world.bookId(), DEFAULT_TENANT_ID, member).orElseThrow());
            collaboratorRepository.flush();
            return null;
        });
        switchTo(member);
        assertDenied(world);
        verifyNoInteractions(assistant);
    }

    private void assertDenied(World world) {
        assertExports(world.bookId(), false);
        assertAnalysis(world.sceneId(), false);
    }

    private void assertExports(UUID bookId, boolean allowed) {
        for (ExportFormat format : ExportFormat.values()) {
            check(() -> exports.exportManuscript(bookId, format, false, false), allowed);
            check(() -> exports.exportNotebook(bookId, format, true, true), allowed);
        }
        check(() -> exports.exportMarkdown(bookId, false, false), allowed);
        check(() -> exports.exportDocx(bookId, false, false), allowed);
        check(() -> exports.getMarkdownFileName(bookId), allowed);
        check(() -> exports.getDocxFileName(bookId), allowed);
    }

    private void check(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, boolean allowed) {
        if (allowed) assertThatCode(call).doesNotThrowAnyException();
        else assertThatThrownBy(call).isInstanceOf(ResourceNotFoundException.class);
    }

    private void assertAnalysis(UUID sceneId, boolean allowed) {
        if (allowed) {
            when(assistant.provider()).thenReturn("openai");
            when(assistant.model()).thenReturn("gpt-4o-mini");
            when(assistant.analyzeScene(any())).thenReturn(LlmCallResult.of(new SceneAnalysisResponse(
                    "Synthetic summary", "tone", "pace", List.of(), List.of(), List.of())));
            assertThat(analysis.analyze(sceneId, new SceneAnalysisRequest(null)).summary()).isEqualTo("Synthetic summary");
            assertThat(tools.analisarCena(sceneId.toString(), null).summary()).isEqualTo("Synthetic summary");
            verify(assistant, times(2)).analyzeScene(any());
        } else {
            assertThatThrownBy(() -> analysis.analyze(sceneId, new SceneAnalysisRequest("synthetic focus")))
                    .isInstanceOf(ResourceNotFoundException.class).hasMessageContaining("Scene not found");
            assertThatThrownBy(() -> tools.analisarCena(sceneId.toString(), "synthetic focus"))
                    .isInstanceOf(McpToolException.class).hasMessageContaining("not_found")
                    .hasMessageNotContaining("synthetic focus");
            verifyNoInteractions(assistant);
        }
    }

    private World world() {
        var book = createBook("Synthetic private title");
        var scene = createScene(createChapter(createSection(book, "Part"), "Chapter"),
                "Scene", SceneStatus.DRAFT, 0, "synthetic manuscript canary");
        return new World(book.id(), scene.id());
    }
    private record World(UUID bookId, UUID sceneId) {}

    private UUID grantRole(UUID bookId, BookRole role) {
        return inTransaction(() -> {
            UUID userId = createMember(
                    DEFAULT_TENANT_ID,
                    "Collaborator " + role,
                    "manuscript-" + role.name().toLowerCase() + "-" + UUID.randomUUID() + "@iwrite.local"
            );
            BookCollaborator collaborator = new BookCollaborator();
            collaborator.setTenant(entityManager.getReference(Tenant.class, DEFAULT_TENANT_ID));
            collaborator.setBook(entityManager.getReference(Book.class, bookId));
            collaborator.setUser(entityManager.getReference(User.class, userId));
            collaborator.setCreatedBy(entityManager.getReference(User.class, DEFAULT_USER_ID));
            collaborator.setRole(role);
            collaboratorRepository.saveAndFlush(collaborator);
            return userId;
        });
    }

    private UUID createMember(UUID tenantId, String displayName, String email) {
        return inTransaction(() -> {
            User user = new User();
            user.setDisplayName(displayName);
            user.setEmail(email);
            user.setTimeZoneId("UTC");
            entityManager.persist(user);

            TenantMembership membership = new TenantMembership();
            membership.setTenant(entityManager.getReference(Tenant.class, tenantId));
            membership.setUser(user);
            membership.setRole(TenantMembershipRole.OWNER);
            entityManager.persist(membership);
            entityManager.flush();
            return user.getId();
        });
    }

    private ForeignIdentity createForeignIdentity() {
        return inTransaction(() -> {
            Tenant tenant = new Tenant();
            tenant.setName("Foreign manuscript workspace");
            tenant.setDefaultTimeZoneId("UTC");
            Tenant savedTenant = tenantRepository.save(tenant);
            UUID userId = createMember(savedTenant.getId(), "Foreign User", "manuscript-foreign-" + UUID.randomUUID() + "@iwrite.local");
            return new ForeignIdentity(userId, savedTenant.getId());
        });
    }

    private void switchTo(UUID userId) {
        switchTo(userId, DEFAULT_TENANT_ID);
    }

    private void switchTo(UUID userId, UUID tenantId) {
        currentUserProvider.switchTo(userId, tenantId, ZoneId.of("UTC"));
    }

    private record ForeignIdentity(UUID userId, UUID tenantId) {
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class CurrentUserTestConfiguration {

        @Bean
        @Primary
        SwitchableCurrentUserProvider switchableCurrentUserProvider() {
            return new SwitchableCurrentUserProvider();
        }
    }
}
