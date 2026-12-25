package com.iwrite.common.validation;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Required text with something to read in it. Use instead of {@code @NotBlank}, which since Hibernate
 * Validator 9 accepts text made up only of control characters: a NUL would then reach PostgreSQL and
 * fail there, and any other one would be stored as an invisible title.
 */
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = NotBlankText.Validator.class)
public @interface NotBlankText {

    String message() default "{jakarta.validation.constraints.NotBlank.message}";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<NotBlankText, String> {

        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            return value != null && !RequestValidation.isBlankText(value);
        }
    }
}
