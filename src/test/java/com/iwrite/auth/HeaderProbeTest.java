package com.iwrite.auth;

import com.iwrite.support.PostgresIntegrationTest;
import jakarta.servlet.http.HttpServletResponse;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(HeaderProbeTest.ProbeConfiguration.class)
class HeaderProbeTest extends PostgresIntegrationTest {
    @LocalServerPort int port;
    @TestConfiguration(proxyBeanMethods = false)
    static class ProbeConfiguration {
        @TestComponent @RestController static class ProbeController {
        @GetMapping(value="/api/auth/login", params="probe")
        void probe(HttpServletResponse response) throws Exception {
            byte[] body = "synthetic".getBytes(java.nio.charset.StandardCharsets.UTF_8);
            response.setIntHeader("Content-Length", body.length);
            response.getOutputStream().write(body);
        }
        }
    }
    @Test void securityHeadersSurviveContentLengthCommit() throws Exception {
        var client = HttpClient.newHttpClient();
        var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/auth/login?probe=1")).build();
        var response = client.send(req, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.headers().allValues("Cache-Control")).singleElement()
                .asString().contains("no-store").doesNotContain("public");
        assertThat(response.headers().allValues("X-Content-Type-Options")).containsExactly("nosniff");
    }
}
