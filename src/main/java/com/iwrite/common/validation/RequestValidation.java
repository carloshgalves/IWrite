package com.iwrite.common.validation;

import com.iwrite.common.exception.BadRequestException;

public final class RequestValidation {

    private RequestValidation() {
    }

    /** {@code isBlank} covers Unicode spaces and {@code trim} covers control characters; neither covers both. */
    static boolean isBlankText(String value) {
        return value.isBlank() || value.trim().isEmpty();
    }

    public static void rejectBlankWhenPresent(String fieldName, String value) {
        if (value != null && isBlankText(value)) {
            throw new BadRequestException(fieldName + " must not be blank");
        }
    }
}
