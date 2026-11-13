package com.iwrite.recovery;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import java.nio.file.Files;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertThrows;

/** Invoked only by the synthetic drill against its loopback proxy. */
@EnabledIfEnvironmentVariable(named = "IWRITE_RECOVERY_FLYWAY", matches = "migrate|validate|failure")
class RecoveryFlywayTest {
    @Test
    void executeFlyway() throws Exception {
        String url = guardDatabase();
        String mode = System.getenv("IWRITE_RECOVERY_FLYWAY");
        var config = Flyway.configure().dataSource(url, "postgres", "")
                .locations("classpath:db/migration");
        if (mode.equals("failure")) {
            Path directory = Files.createTempDirectory("iwrite-bad-migration-");
            Path migration = directory.resolve("V999__synthetic_failure.sql");
            try {
                Files.writeString(migration, "ALTER TABLE scenes DROP COLUMN content_text; SELECT 1/0;");
                config.locations("classpath:db/migration", "filesystem:" + directory);
                Exception failure = assertThrows(Exception.class, () -> config.load().migrate());
                Throwable cause = failure;
                boolean divisionByZero = false;
                while (cause != null) {
                    if (cause instanceof SQLException sql && "22012".equals(sql.getSQLState())) divisionByZero = true;
                    cause = cause.getCause();
                }
                if (!divisionByZero) throw new AssertionError("Expected synthetic division by zero", failure);
            } finally {
                Files.deleteIfExists(migration);
                Files.deleteIfExists(directory);
            }
        } else if (mode.equals("migrate")) {
            config.load().migrate();
        } else {
            config.load().validate();
        }
    }
    static String guardDatabase() throws Exception {
        String port = System.getenv("IWRITE_RECOVERY_PORT");
        String url = "jdbc:postgresql://127.0.0.1:" + port + "/drill";
        String marker = System.getenv("IWRITE_RECOVERY_MARKER");
        if (marker == null || !marker.matches("[0-9a-f]{64}")) {
            throw new IllegalStateException("Missing synthetic drill marker");
        }
        try (var connection = DriverManager.getConnection(url, "postgres", "");
             var statement = connection.createStatement();
             var rows = statement.executeQuery("SELECT token FROM recovery_guard.marker")) {
            if (!rows.next() || !marker.equals(rows.getString(1)) || rows.next()) {
                throw new IllegalStateException("Database is not owned by this drill");
            }
        }
        return url;
    }

}
