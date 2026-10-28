package com.iwrite.scene.dto;

import java.time.Instant;
import java.util.UUID;
import java.util.Set;
import com.iwrite.book.authorization.BookCapability;

/** A resource-scoped, read-only working set, separate from Full Book Export and draft retention. */
public record OfflineSceneResponse(
        String scope,
        UUID sceneId,
        UUID bookId,
        String title,
        String contentText,
        long contentRevision,
        Set<BookCapability> capabilities,
        Instant validatedAt,
        Instant expiresAt
) {
}
