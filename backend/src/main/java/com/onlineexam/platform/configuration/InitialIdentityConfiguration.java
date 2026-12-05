package com.onlineexam.platform.configuration;

import com.onlineexam.platform.service.IdentityService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration(proxyBeanMethods = false)
@Profile("migration")
class InitialIdentityConfiguration {
    @Bean
    ApplicationRunner initialIdentity(IdentityService identity, JdbcClient jdbc, ObjectMapper json, TransactionTemplate transactions,
            @Value("${BOOTSTRAP_ADMIN_USERNAME:admin}") String name,
            @Value("${BOOTSTRAP_ADMIN_PASSWORD:}") String password,
            @Value("${EXAM_SEED_DEV_GRADE:false}") boolean seedGrade,
            @Value("${EXAM_INITIAL_GRADES_JSON:}") String configuredGrades,
            @Value("${EXAM_REQUIRE_GRADES:false}") boolean requireGrades) {
        return args -> {
            var grades = parseGrades(json, configuredGrades);
            transactions.executeWithoutResult(transaction -> {
                // Serialize concurrent initializers, including name checks without a UNIQUE constraint.
                jdbc.sql("LOCK TABLE grades IN SHARE ROW EXCLUSIVE MODE").update();
                for (var grade : grades) {
                    var conflicts = jdbc.sql("SELECT id,name FROM grades WHERE id=:id OR name=:name")
                            .param("id", grade.id()).param("name", grade.name())
                            .query((row, index) -> new InitialGrade(row.getObject("id", UUID.class), row.getString("name"))).list();
                    if (conflicts.stream().anyMatch(existing -> !existing.equals(grade))) throw invalidGrades();
                }
                for (var grade : grades) jdbc.sql("INSERT INTO grades(id,name) VALUES (:id,:name) ON CONFLICT(id) DO NOTHING")
                        .param("id", grade.id()).param("name", grade.name()).update();
                if (seedGrade) jdbc.sql("INSERT INTO grades (id, name) VALUES (:id, '演示年级') ON CONFLICT (id) DO NOTHING")
                        .param("id", UUID.fromString("62f9b743-a13e-4267-8810-3f41c8120110")).update();
                if (requireGrades && jdbc.sql("SELECT count(*) FROM grades WHERE enabled").query(Long.class).single() == 0)
                    throw new IllegalStateException("EXAM_INITIAL_GRADES_JSON must configure an enabled grade (EXAM_REQUIRE_GRADES=true)");
                if (!password.isBlank()) identity.bootstrap(name, password);
            });
        };
    }

    private record InitialGrade(UUID id, String name) {}

    private static List<InitialGrade> parseGrades(ObjectMapper json, String value) {
        if (value.isBlank()) return List.of();
        try {
            var root = json.readTree(value);
            if (!root.isArray() || root.size() > 100) throw invalidGrades();
            var ids = new HashSet<UUID>(); var names = new HashSet<String>(); var result = new ArrayList<InitialGrade>();
            for (var item : root) {
                if (!item.isObject() || item.size() != 2 || !item.path("id").isTextual() || !item.path("name").isTextual()) throw invalidGrades();
                var id = UUID.fromString(item.path("id").asText());
                if (!id.toString().equalsIgnoreCase(item.path("id").asText())) throw invalidGrades();
                String name = item.path("name").asText().strip();
                if (name.isEmpty() || name.codePointCount(0, name.length()) > 100
                        || name.codePoints().anyMatch(c -> Character.isISOControl(c) || Character.getType(c) == Character.FORMAT
                            || Character.getType(c) == Character.SURROGATE || Character.getType(c) == Character.UNASSIGNED)
                        || !ids.add(id) || !names.add(name)) throw invalidGrades();
                result.add(new InitialGrade(id, name));
            }
            return result;
        } catch (Exception error) {
            // Configuration may contain sensitive input: never include the raw JSON or parser cause.
            throw invalidGrades();
        }
    }

    private static IllegalStateException invalidGrades() {
        return new IllegalStateException("EXAM_INITIAL_GRADES_JSON must contain at most 100 distinct {id: UUID, name: 1-100 printable characters} entries without existing conflicts");
    }
}
