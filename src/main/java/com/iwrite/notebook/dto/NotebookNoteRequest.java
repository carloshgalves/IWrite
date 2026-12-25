package com.iwrite.notebook.dto;

import com.iwrite.common.validation.NotBlankText;
import com.iwrite.notebook.entity.NotebookNoteStatus;

import java.util.UUID;

public record NotebookNoteRequest(
        @NotBlankText String title,
        String content,
        UUID categoryId,
        NotebookNoteStatus status
) {
}
