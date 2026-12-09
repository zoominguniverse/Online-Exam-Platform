package com.onlineexam.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;

@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "spring.flyway.enabled=true")
class VersionIntegrationTest {
    @LocalServerPort int port;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Value("${EXAM_TEST_EXPECTED_VERSION:v1}") String expectedVersion;

    @Test
    void reportsTheVersionAndReadinessAfterMigration() throws Exception {
        try (var http = HttpClient.newHttpClient()) {
            var response = http.send(request("/api/v1/version"), HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(200);
            var body = json.readTree(response.body());
            assertThat(body).isNotNull();
            assertThat(body.path("code").asInt(-1)).isZero();
            assertThat(body.path("data").path("apiVersion").asText()).isEqualTo(expectedVersion);
            assertThat(body.path("requestId").asText()).isNotBlank();
            var readiness = http.send(request("/actuator/health/readiness"), HttpResponse.BodyHandlers.discarding());
            assertThat(readiness.statusCode()).isEqualTo(200);
        }
        assertThat(jdbc.queryForObject("SELECT to_regclass('public.grades')::text", String.class))
                .isEqualTo("grades");
    }

    private HttpRequest request(String path) {
        return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).build();
    }
}
