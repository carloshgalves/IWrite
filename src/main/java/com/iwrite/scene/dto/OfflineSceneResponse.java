package com.iwrite.scene.dto;

import java.time.Instant;
import java.util.UUID;

/** A resource-scoped, read-only working set, separate from Full Book Export and draft retention. */
public record OfflineSceneResponse(
        String scope,
        UUID sceneId,
        UUID bookId,
        String title,
        String contentText,
        long contentRevision,
        Instant validatedAt,
        Instant expiresAt
) {
}
