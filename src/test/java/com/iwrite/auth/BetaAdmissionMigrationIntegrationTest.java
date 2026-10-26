package com.iwrite.auth;

import com.iwrite.support.PostgresIntegrationTest;
import com.iwrite.support.TestDatabaseInitializer;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class BetaAdmissionMigrationIntegrationTest extends PostgresIntegrationTest {
    @Test
    void upgradeFromV38PreservesLegacyDataAndEnforcesAdmissionConstraints() throws Exception {
        String schema = "beta_" + UUID.randomUUID().toString().replace("-", "");
        try (Connection connection = TestDatabaseInitializer.openDirectConnection(); var statement = connection.createStatement()) {
            statement.execute("CREATE SCHEMA " + schema);
            try {
                migrate(schema, "38");
                statement.execute("SET search_path TO " + schema);
                statement.execute("INSERT INTO books (id, title, status, tenant_id, owner_user_id, created_at, updated_at) VALUES "
                        + "(gen_random_uuid(), 'Synthetic legacy book', 'DRAFT', '00000000-0000-0000-0000-000000000001', "
                        + "'00000000-0000-0000-0000-000000000002', now(), now())");
                migrate(schema, "39");
                assertThat(scalar(connection, "SELECT count(*) FROM books")).isEqualTo("1");
                assertThat(scalar(connection, "SELECT count(*) FROM users")).isEqualTo("1");
                assertThat(scalar(connection, "SELECT count(*) FROM tenant_memberships")).isEqualTo("1");
                assertThat(scalar(connection, "SELECT registration_open FROM beta_admission_policy")).isEqualTo("f");
                assertThat(scalar(connection, "SELECT count(*) FROM beta_participants")).isEqualTo("0");
                assertThrows(SQLException.class, () -> statement.execute("INSERT INTO beta_admission_policy VALUES (2, true)"));
                assertThrows(SQLException.class, () -> statement.execute("INSERT INTO beta_admission_policy VALUES (1, true)"));
                statement.execute("INSERT INTO beta_participants (slot) SELECT generate_series(1,10)");
                assertThrows(SQLException.class, () -> statement.execute("INSERT INTO beta_participants (slot) VALUES (11)"));
                assertThrows(SQLException.class, () -> statement.execute("INSERT INTO beta_participants (slot) VALUES (0)"));
                assertThrows(SQLException.class, () -> statement.execute("INSERT INTO beta_participants (slot) VALUES (1)"));
                statement.execute("UPDATE beta_participants SET user_id = '00000000-0000-0000-0000-000000000002' WHERE slot = 1");
                assertThrows(SQLException.class, () -> statement.execute("UPDATE beta_participants SET user_id = '00000000-0000-0000-0000-000000000002' WHERE slot = 2"));
                assertThrows(SQLException.class, () -> statement.execute("UPDATE beta_participants SET user_id = gen_random_uuid() WHERE slot = 2"));
                for (String email : new String[]{"Mixed@example.test", " spaces@example.test", "no-at", "a@b.test\n", "nonasciié@example.test"}) {
                    assertThrows(SQLException.class, () -> statement.execute("INSERT INTO beta_admission_grants(email, expires_at) VALUES ('" + email + "', now())"));
                }
                assertThrows(SQLException.class, () -> statement.execute("INSERT INTO beta_admission_grants(email, token_hash, expires_at) VALUES ('valid@example.test', 'raw-token', now())"));
                statement.execute("INSERT INTO beta_admission_grants(email, expires_at) VALUES ('valid@example.test', now())");
                assertThrows(SQLException.class, () -> statement.execute("UPDATE beta_admission_grants SET consumed_at = now()"));
                assertThrows(SQLException.class, () -> statement.execute("UPDATE beta_admission_grants SET participant_slot = 1"));
                statement.execute("UPDATE beta_admission_grants SET participant_slot = 1, consumed_at = now()");
                // Participant deletion is not part of account deletion. The cumulative pilot cap survives it.
                statement.execute("DELETE FROM books");
                statement.execute("DELETE FROM users");
                assertThat(scalar(connection, "SELECT count(*) FROM beta_participants")).isEqualTo("10");
                assertThat(scalar(connection, "SELECT count(*) FROM beta_participants WHERE user_id IS NOT NULL")).isEqualTo("0");
                assertThat(scalar(connection, "SELECT count(*) FROM beta_admission_grants WHERE consumed_at IS NOT NULL")).isEqualTo("1");
            } finally {
                statement.execute("SET search_path TO public");
                statement.execute("DROP SCHEMA " + schema + " CASCADE");
            }
        }
    }

    private void migrate(String schema, String target) {
        Flyway.configure().dataSource(TestDatabaseInitializer.testDbUrl(), TestDatabaseInitializer.username(), TestDatabaseInitializer.password())
                .schemas(schema).defaultSchema(schema).target(target).locations("classpath:db/migration").load().migrate();
    }

    private String scalar(Connection connection, String query) throws SQLException {
        try (var statement = connection.createStatement(); var rows = statement.executeQuery(query)) {
            rows.next();
            return rows.getString(1);
        }
    }
}
