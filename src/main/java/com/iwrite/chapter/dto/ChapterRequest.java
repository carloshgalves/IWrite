package com.iwrite.chapter.dto;

import com.iwrite.common.validation.NotBlankText;
import jakarta.validation.constraints.PositiveOrZero;

public record ChapterRequest(
        @NotBlankText String title,
        String summary,
        @PositiveOrZero Integer sortOrder
) {
}
