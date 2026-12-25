package com.iwrite.section.dto;

import com.iwrite.common.validation.NotBlankText;
import com.iwrite.section.entity.SectionType;
import jakarta.validation.constraints.PositiveOrZero;

public record BookSectionRequest(
        @NotBlankText String title,
        SectionType type,
        @PositiveOrZero Integer sortOrder
) {
}
