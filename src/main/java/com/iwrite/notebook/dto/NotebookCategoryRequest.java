package com.iwrite.notebook.dto;

import com.iwrite.common.validation.NotBlankText;

public record NotebookCategoryRequest(
        @NotBlankText String name,
        Integer sortOrder
) {
}
