package com.iwrite.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;

class BetaSafetyConfigurationTest {
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withInitializer(context -> new BetaSafetyConfiguration().postProcessEnvironment(context.getEnvironment(), null))
            .withPropertyValues("spring.profiles.active=beta", "DB_URL=jdbc:postgresql://db:5432/beta",
                    "DB_USERNAME=beta_user", "DB_PASSWORD=synthetic-password", "APP_CORS_ALLOWED_ORIGINS=https://beta.example.test",
                    "server.address=127.0.0.1", "server.servlet.session.cookie.secure=true", "server.forward-headers-strategy=none", "spring.ai.model.chat=none",
                    "spring.ai.model.embedding=none", "spring.ai.model.image=none", "spring.ai.model.moderation=none",
                    "spring.ai.model.audio.speech=none", "spring.ai.model.audio.transcription=none", "spring.ai.mcp.server.enabled=false", "iwrite.ai.audit.pricing.enabled=false",
                    "iwrite.current-user.development.enabled=false", "iwrite.demo.seed.enabled=false",
                    "iwrite.auth.credential-provisioning.enabled=false", "iwrite.auth.beta-admission.required=true",
                    "spring.flyway.enabled=true", "spring.flyway.locations=classpath:db/migration",
                    "spring.datasource.url=${DB_URL}", "spring.datasource.username=${DB_USERNAME}",
                    "spring.datasource.password=${DB_PASSWORD}", "app.cors.allowed-origins=${APP_CORS_ALLOWED_ORIGINS}");

    @Test void acceptsExplicitSafeConfiguration() {
        runner.run(context -> assertThat(context).hasNotFailed());
    }

    @Test void rejectsMissingAndUnsafeConfiguration() {
        for (String bad : new String[]{"DB_PASSWORD=", "DB_URL=", "APP_CORS_ALLOWED_ORIGINS=http://localhost:3000",
                "APP_CORS_ALLOWED_ORIGINS=https://*.example.test", "APP_CORS_ALLOWED_ORIGINS=https://localhost.", "APP_CORS_ALLOWED_ORIGINS=https://test.localhost", "iwrite.auth.trusted-proxies=0.0.0.0/0", "APP_CORS_ALLOWED_ORIGINS=https://127.0.0.1", "APP_CORS_ALLOWED_ORIGINS=https://[0:0:0:0:0:0:0:1]",
                "DB_URL=jdbc:postgresql://localhost:5435/iwrite", "DB_PASSWORD=postgres", "server.address=0.0.0.0", "server.servlet.session.cookie.secure=false", "server.forward-headers-strategy=framework",
                "DB_URL=jdbc:postgresql://db/beta?password=bad",
                "iwrite.current-user.development.enabled=true", "iwrite.demo.seed.enabled=true",
                "spring.ai.model.chat=openai", "spring.ai.model.embedding=openai", "spring.ai.model.image=openai",
                "spring.flyway.enabled=false", "spring.flyway.locations=classpath:other",
                "spring.flyway.url=jdbc:postgresql://localhost:5435/iwrite", "spring.datasource.hikari.jdbc-url=jdbc:postgresql://localhost/test", "spring.ai.mcp.server.enabled=true",
                "iwrite.ai.audit.pricing.enabled=true", "iwrite.auth.beta-admission.required=false",
                "iwrite.auth.credential-provisioning.enabled=true", "spring.profiles.active=beta,demo"}) {
            runner.withPropertyValues(bad).run(context -> assertThat(context).hasFailed());
        }
    }
}
