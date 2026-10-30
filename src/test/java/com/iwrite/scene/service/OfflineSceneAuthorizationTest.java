package com.iwrite.scene.service;

import com.iwrite.book.authorization.BookAccessContext;
import com.iwrite.book.authorization.BookCapability;
import com.iwrite.book.authorization.BookRelationship;
import com.iwrite.book.entity.Book;
import com.iwrite.book.entity.BookRole;
import com.iwrite.scene.repository.SceneRepository;
import com.iwrite.book.service.BookAccessService;
import com.iwrite.common.exception.ResourceNotFoundException;
import com.iwrite.scene.entity.Scene;
import com.iwrite.user.context.CurrentUserProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Duration;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OfflineSceneAuthorizationTest {
    @Mock SceneRepository scenes;
    @Mock BookAccessService accessService;
    @Mock CurrentUserProvider identity;
    @InjectMocks SceneService service;
    final UUID tenantId = UUID.randomUUID(), userId = UUID.randomUUID();
    final UUID sceneId = UUID.randomUUID(), bookId = UUID.randomUUID();
    Scene scene;
    Book book;

    @BeforeEach void setup() {
        book = new Book(); org.springframework.test.util.ReflectionTestUtils.setField(book, "id", bookId);
        scene = new Scene(); org.springframework.test.util.ReflectionTestUtils.setField(scene, "id", sceneId); scene.setBook(book);
        scene.setTitle("Synthetic title"); scene.setContentText("SYNTHETIC PRIVATE TEXT");
        scene.setContentRevision(0L);
        when(identity.tenantId()).thenReturn(tenantId);
        when(scenes.findByIdAndTenantId(sceneId, tenantId)).thenReturn(Optional.of(scene));
    }

    void access(BookRelationship relationship, BookRole role) {
        var context = new BookAccessContext(bookId, tenantId, userId, relationship, role,
                Set.of(BookCapability.READ_MANUSCRIPT), Set.of());
        when(accessService.requireAccessibleBook(bookId, BookCapability.READ_MANUSCRIPT))
                .thenReturn(new BookAccessService.AccessibleBook(book, context));
    }

    @Test void ownerReceivesExactly72HoursForOnlyTheRequestedScene() {
        access(BookRelationship.OWNER, null);
        var grant = service.findOfflineById(sceneId);
        assertThat(Duration.between(grant.validatedAt(), grant.expiresAt())).isEqualTo(Duration.ofHours(72));
        assertThat(grant.sceneId()).isEqualTo(sceneId);
        assertThat(grant.bookId()).isEqualTo(bookId);
        assertThat(grant.contentText()).isEqualTo("SYNTHETIC PRIVATE TEXT");
        assertThat(grant.capabilities()).containsExactly(BookCapability.READ_MANUSCRIPT);
        var response = new com.iwrite.scene.controller.SceneController(service, null).findOfflineById(sceneId);
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
    }

    @ParameterizedTest @EnumSource(BookRole.class)
    void bookReadCapabilityDoesNotProveEditorialAssignmentOrOtherOfflineAuthority(BookRole role) {
        access(BookRelationship.COLLABORATOR, role);
        assertThatThrownBy(() -> service.findOfflineById(sceneId))
                .isInstanceOf(ResourceNotFoundException.class).hasMessageStartingWith("Scene not found:");
    }

    @Test void revokedBookAccessKeepsTheSameNonEnumerableDenial() {
        when(accessService.requireAccessibleBook(bookId, BookCapability.READ_MANUSCRIPT))
                .thenThrow(new ResourceNotFoundException("Book not found"));
        assertThatThrownBy(() -> service.findOfflineById(sceneId))
                .isInstanceOf(ResourceNotFoundException.class).hasMessageStartingWith("Scene not found:");
    }
}
