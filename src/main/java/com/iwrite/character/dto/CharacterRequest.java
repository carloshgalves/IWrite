package com.iwrite.character.dto;

import com.iwrite.common.validation.NotBlankText;
import jakarta.validation.constraints.PositiveOrZero;

public record CharacterRequest(
        @NotBlankText String name,
        String nickname,
        @PositiveOrZero Integer age,
        String sex,
        String narrativeFunction,
        String goal,
        String conflict,
        String arc,
        String physicalDescription,
        String personality,
        String biography,
        String notes
) {
}
