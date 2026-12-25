package com.iwrite.item.dto;

import com.iwrite.common.validation.NotBlankText;

import java.util.UUID;

public record ItemRequest(
        @NotBlankText String name,
        String type,
        String description,
        String origin,
        UUID currentOwnerCharacterId,
        String narrativeImportance,
        String notes
) {
}
