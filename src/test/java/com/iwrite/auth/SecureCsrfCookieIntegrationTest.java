package com.iwrite.auth;

import com.iwrite.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
@TestPropertySource(properties = "server.servlet.session.cookie.secure=true")
class SecureCsrfCookieIntegrationTest extends PostgresIntegrationTest {
    @Autowired MockMvc mvc;

    @Test void csrfCookieIsSecureEvenWhenProxyToBackendUsesHttp() throws Exception {
        mvc.perform(get("/api/auth/csrf").secure(false))
                .andExpect(status().isNoContent()).andExpect(cookie().secure("XSRF-TOKEN", true));
    }
}
