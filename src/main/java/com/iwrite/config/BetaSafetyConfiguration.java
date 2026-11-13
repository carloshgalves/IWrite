package com.iwrite.config;

import java.net.URI;
import java.util.Arrays;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.config.ConfigDataEnvironmentPostProcessor;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.Environment;
import org.springframework.core.env.EnumerablePropertySource;
import java.util.Set;
import java.util.Locale;

/** Refuse unsafe beta combinations before the application starts serving requests. */
public class BetaSafetyConfiguration implements EnvironmentPostProcessor, Ordered {
    @Override
    public int getOrder() { return ConfigDataEnvironmentPostProcessor.ORDER + 1; }

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment env, SpringApplication application) {
        if (Arrays.stream(env.getActiveProfiles()).noneMatch("beta"::equals)) return;
        if (Arrays.stream(env.getActiveProfiles()).anyMatch(p -> p.equals("demo") || p.equals("development"))) {
            fail("incompatible profile");
        }
        for (String key : new String[]{"DB_URL", "DB_USERNAME", "DB_PASSWORD"}) {
            if (env.getProperty(key, "").isBlank()) fail("missing " + key);
        }
        for (String[] pair : new String[][]{{"DB_URL", "spring.datasource.url"},
                {"DB_USERNAME", "spring.datasource.username"}, {"DB_PASSWORD", "spring.datasource.password"},
                {"APP_CORS_ALLOWED_ORIGINS", "app.cors.allowed-origins"}}) {
            if (!env.getProperty(pair[0], "").equals(env.getProperty(pair[1], ""))) fail("inconsistent " + pair[1]);
        }
        String dbUrl = env.getProperty("DB_URL", "");
        if (!dbUrl.matches("jdbc:postgresql://db:5432/[A-Za-z0-9_]+")
                || "postgres".equals(env.getProperty("DB_PASSWORD"))) fail("unsafe database");
        Set<String> allowedDatabaseProperties = Set.of("springdatasourceurl", "springdatasourceusername",
                "springdatasourcepassword", "springdatasourcedriverclassname", "springdatasourcehikarimaximumpoolsize",
                "springflywayenabled", "springflywaylocations");
        env.getPropertySources().forEach(source -> {
            if (source instanceof EnumerablePropertySource<?> enumerable) {
                for (String name : enumerable.getPropertyNames()) {
                    String normalized = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
                    if ((normalized.startsWith("springdatasource") || normalized.startsWith("springflyway"))
                            && !allowedDatabaseProperties.contains(normalized)) fail("unsupported database override");
                }
            }
        });
        String origin = env.getProperty("APP_CORS_ALLOWED_ORIGINS", "");
        try {
            URI uri = URI.create(origin);
            if (!"https".equals(uri.getScheme()) || uri.getHost() == null || ((uri.getHost().equalsIgnoreCase("localhost") || uri.getHost().toLowerCase(Locale.ROOT).replaceAll("\\.$", "").endsWith(".localhost") || uri.getHost().equalsIgnoreCase("localhost.")) || uri.getHost().matches("[0-9.]+") || uri.getHost().contains(":"))
                    || uri.getUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null
                    || (uri.getRawPath() != null && !uri.getRawPath().isEmpty()) || origin.contains("*")) fail("invalid origin");
        } catch (IllegalArgumentException ex) { fail("invalid origin"); }
        String trustedProxies = env.getProperty("iwrite.auth.trusted-proxies", "");
        if (!trustedProxies.isEmpty() && !trustedProxies.equals("127.0.0.1")) fail("unsafe trusted proxies");
        require(env, "spring.flyway.enabled", "true");
        require(env, "spring.flyway.locations", "classpath:db/migration");
        require(env, "server.address", "127.0.0.1");
        require(env, "server.servlet.session.cookie.secure", "true");
        require(env, "server.forward-headers-strategy", "none");
        for (String model : new String[]{"chat", "embedding", "image", "moderation", "audio.speech", "audio.transcription"}) {
            require(env, "spring.ai.model." + model, "none");
        }
        require(env, "spring.ai.mcp.server.enabled", "false");
        require(env, "iwrite.ai.audit.pricing.enabled", "false");
        require(env, "iwrite.current-user.development.enabled", "false");
        require(env, "iwrite.demo.seed.enabled", "false");
        require(env, "iwrite.auth.credential-provisioning.enabled", "false");
        require(env, "iwrite.auth.beta-admission.required", "true");
    }

    private static void require(Environment env, String key, String expected) {
        if (!expected.equalsIgnoreCase(env.getProperty(key, ""))) fail("unsafe " + key);
    }
    private static void fail(String reason) { throw new IllegalStateException("Unsafe beta configuration: " + reason); }
}
