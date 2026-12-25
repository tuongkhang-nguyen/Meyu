package com.littleenglishquest;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.flywaydb.core.Flyway;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;

final class PostgresMigrationDatabase implements AutoCloseable {
    private static final Pattern LOCAL_URL = Pattern.compile(
        "jdbc:postgresql://(?:127\\.0\\.0\\.1|\\[::1\\]):([0-9]{1,5})/(meyu_mt12a(?:_[a-z0-9]+)*)");
    private final HikariDataSource pool;
    private final String database;

    PostgresMigrationDatabase(String url, String user, String password, String confirmation, int poolSize) throws SQLException {
        var parsed = LOCAL_URL.matcher(url == null ? "" : url);
        if (!parsed.matches() || Integer.parseInt(parsed.group(1)) > 65535 || Integer.parseInt(parsed.group(1)) == 0
            || parsed.group(2).length() > 63 || !parsed.group(2).equals(confirmation) || user == null || user.isBlank()
            || poolSize < 1 || poolSize > 5) throw new MigrationFailure("INVALID_TEST_DATABASE");
        this.database = confirmation;
        var config = new HikariConfig();
        config.setPoolName("meyu-mt12a");
        config.setJdbcUrl(url);
        config.setUsername(user);
        config.setPassword(password);
        config.setMaximumPoolSize(poolSize);
        config.setMinimumIdle(0);
        config.setConnectionTimeout(5000);
        config.setValidationTimeout(2000);
        config.addDataSourceProperty("connectTimeout", "5");
        config.addDataSourceProperty("socketTimeout", "35");
        config.addDataSourceProperty("options", "-c statement_timeout=30000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=30000");
        pool = new HikariDataSource(config);
        try (var connection = pool.getConnection(); var query = connection.createStatement();
             var result = query.executeQuery("SELECT current_database()")) {
            if (!result.next() || !database.equals(result.getString(1))) throw new MigrationFailure("TEST_DATABASE_MISMATCH");
        } catch (SQLException | RuntimeException failure) {
            pool.close();
            throw failure;
        }
    }

    int schema() {
        int applied = Flyway.configure().dataSource(pool).defaultSchema("meyu").schemas("meyu")
            .locations("classpath:db/migration").cleanDisabled(true).load().migrate().migrationsExecuted;
        var registry = new StandardServiceRegistryBuilder().applySettings(Map.of(
            "hibernate.connection.datasource", pool, "hibernate.hbm2ddl.auto", "validate",
            "hibernate.show_sql", false, "hibernate.format_sql", false)).build();
        try (var factory = new MetadataSources(registry).addAnnotatedClass(TeacherIdentity.class).buildMetadata().buildSessionFactory()) {
            return applied;
        } finally {
            StandardServiceRegistryBuilder.destroy(registry);
        }
    }

    Connection connection() throws SQLException { return pool.getConnection(); }
    @Override public void close() { pool.close(); }

    @Entity
    @Table(name = "teachers", schema = "meyu")
    static class TeacherIdentity {
        @Id UUID id;
        @Column(name = "display_name", nullable = false, length = 100) String displayName;
        @Column(nullable = false, length = 12) String status;
        @Column(name = "credential_version", nullable = false) long credentialVersion;
        @Column(name = "migration_only", nullable = false) boolean migrationOnly;
    }
}
