package com.iwrite.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BetaBootstrapTest {
    @Configuration(proxyBeanMethods = false)
    static class EmptyApplication { }

    private String[] args(String extra) {
        return new String[]{"--spring.profiles.active=beta", "--DB_URL=jdbc:postgresql://db:5432/beta",
                "--DB_USERNAME=beta", "--DB_PASSWORD=synthetic-password",
                "--APP_CORS_ALLOWED_ORIGINS=https://beta.example.test", extra};
    }

    @Test void realConfigDataLoadsSafeBetaDefaults() {
        try (var context = new SpringApplicationBuilder(EmptyApplication.class).web(WebApplicationType.NONE)
                .run(args("--logging.level.root=OFF"))) {
            assertThat(context.getEnvironment().getProperty("server.servlet.session.cookie.secure")).isEqualTo("true");
            assertThat(context.getEnvironment().getProperty("spring.ai.model.chat")).isEqualTo("none");
        }
    }

    @Test void realBootstrapRejectsUnsafeOverridesBeforeBeans() {
        assertThatThrownBy(() -> new SpringApplicationBuilder(EmptyApplication.class).web(WebApplicationType.NONE)
                .run(args("--spring.ai.model.chat=openai")))
                .hasMessageContaining("Unsafe beta configuration");
    }
}
