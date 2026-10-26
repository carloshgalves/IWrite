package com.iwrite.auth;

import com.iwrite.auth.dto.RegisterRequest;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

class BetaAdmissionConfigurationTest {
    @Test
    void betaProfileCannotDisableAdmission() {
        var environment = new MockEnvironment();
        environment.setActiveProfiles("beta");
        assertThatThrownBy(() -> new BetaAdmissionService(mock(JdbcTemplate.class), false, environment))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("requires restricted admission");
    }

    @Test
    void registrationDiagnosticsDoNotRevealCredentialsOrInvitation() {
        var request = new RegisterRequest("Synthetic Name", "synthetic@example.test", "secret-password-1",
                "secret-password-1", "WRITER", "UTC", "synthetic-invitation");
        assertThat(request.toString()).isEqualTo("RegisterRequest[redacted]");
    }
}
