package com.iwrite.location.dto;

import com.iwrite.common.validation.NotBlankText;

public record LocationRequest(
        @NotBlankText String name,
        String type,
        String description,
        String historyContext,
        String narrativeImportance,
        String notes
) {
}
