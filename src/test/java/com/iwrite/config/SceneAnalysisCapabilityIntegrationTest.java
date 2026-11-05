package com.iwrite.config;

import com.iwrite.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.List;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
class SceneAnalysisCapabilityIntegrationTest extends PostgresIntegrationTest {
    @Autowired MockMvc mvc;

    @Test void capabilityRequiresAuthenticationAndReportsDisabledDefault() throws Exception {
        mvc.perform(get("/api/capabilities/scene-analysis")).andExpect(status().isUnauthorized());
        var security = SecurityContextHolder.createEmptyContext();
        security.setAuthentication(UsernamePasswordAuthenticationToken.authenticated("synthetic", "unused", List.of()));
        var session = new MockHttpSession();
        session.setAttribute("SPRING_SECURITY_CONTEXT", security);
        mvc.perform(get("/api/capabilities/scene-analysis").session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sceneAnalysis").value(false));
    }
}
