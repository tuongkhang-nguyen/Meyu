package com.littleenglishquest;

import java.time.Clock;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.data.jpa.autoconfigure.DataJpaRepositoriesAutoConfiguration;
import org.springframework.boot.flyway.autoconfigure.FlywayAutoConfiguration;
import org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication(exclude = {DataSourceAutoConfiguration.class, HibernateJpaAutoConfiguration.class,
    DataJpaRepositoriesAutoConfiguration.class, FlywayAutoConfiguration.class})
@EnableScheduling
public class QuestApplication {
    public static void main(String[] args) {
        SpringApplication.run(QuestApplication.class, args);
    }

    @Bean
    static BeanFactoryPostProcessor requireLegacyRuntime(Environment environment) {
        return ignored -> {
            if (!"legacy".equals(environment.getProperty("quest.persistence.mode", "legacy"))
                || environment.acceptsProfiles(Profiles.of("postgres-dev", "postgres-production", "migration"))) {
                throw new IllegalStateException("MT1.2A supports PostgreSQL only through the offline migration command");
            }
        };
    }

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}
