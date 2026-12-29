package com.littleenglishquest;

import jakarta.annotation.PreDestroy;
import jakarta.servlet.ServletContext;
import jakarta.servlet.SessionTrackingMode;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.apache.catalina.Context;
import org.apache.catalina.core.StandardContext;
import org.apache.catalina.loader.WebappLoader;
import org.apache.catalina.session.StandardManager;
import org.apache.catalina.startup.Tomcat;
import org.apache.tomcat.util.descriptor.web.ErrorPage;
import org.apache.tomcat.util.http.Rfc6265CookieProcessor;
import org.apache.tomcat.websocket.server.WsSci;
import org.slf4j.LoggerFactory;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.logging.LoggingApplicationListener;
import org.springframework.boot.tomcat.TomcatEmbeddedWebappClassLoader;
import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.boot.web.servlet.support.ServletContextApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.Environment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.context.support.StandardServletEnvironment;

/**
 * A second, complete Meyu under /demo that visitors open without a teacher code. It has its own servlet context, beans,
 * sessions and data directory, and is never given the environment variables that lead to the real data. It starts with
 * the first visit and stops when nobody uses it, so it does not hold memory during lessons.
 */
@Controller
@ConditionalOnProperty(name = "quest.demo.enabled", havingValue = "true")
class DemoSite implements WebServerFactoryCustomizer<TomcatServletWebServerFactory> {
    static final String PATH = "/demo";
    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(DemoSite.class);
    private static final Duration RETRY_AFTER_FAILURE = Duration.ofMinutes(1);

    private final Environment environment;
    private final Duration idleLimit;
    private final String waitingPage;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(
        Thread.ofPlatform().daemon().name("meyu-demo-", 0).factory());
    private volatile Context main;
    private boolean opening;
    private long failedAt;
    // Only the worker changes these.
    private StandardContext site;
    private volatile ConfigurableApplicationContext application;
    private Path directory;

    DemoSite(Environment environment) throws IOException {
        this.environment = environment;
        idleLimit = environment.getRequiredProperty("quest.demo.idle-limit", Duration.class);
        waitingPage = new ClassPathResource("demo/waiting.html").getContentAsString(StandardCharsets.UTF_8);
    }

    @Override
    public void customize(TomcatServletWebServerFactory factory) {
        factory.addContextCustomizers(context -> main = context);
    }

    /** Tomcat sends /demo here only while the demo itself is not running. */
    @RequestMapping({PATH, PATH + "/{*route}"})
    ResponseEntity<String> open(HttpServletRequest request) {
        requestStart();
        String route = request.getRequestURI().substring(PATH.length());
        if (route.startsWith("/api/") || route.startsWith("/ws/")) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_JSON).body("{\"code\":\"DEPLOYMENT_NOT_READY\"}");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("Refresh", "2").header("X-Robots-Tag", "noindex")
            .contentType(new MediaType("text", "html", StandardCharsets.UTF_8)).body(waitingPage);
    }

    private synchronized void requestStart() {
        if (opening || main == null || failedAt != 0 && System.nanoTime() - failedAt < RETRY_AFTER_FAILURE.toNanos()) return;
        opening = true;
        worker.execute(() -> {
            boolean started = false;
            try {
                if (application == null) start();
                started = true;
            } catch (IOException | RuntimeException failure) {
                LOG.error("The Meyu demo could not start", failure);
                stop();
            } finally {
                synchronized (this) {
                    opening = false;
                    failedAt = started ? 0 : System.nanoTime();
                }
            }
        });
    }

    private void start() throws IOException {
        long begin = System.nanoTime();
        directory = Files.createTempDirectory("meyu-demo-");
        Path data = Files.createDirectory(directory.resolve("data"));
        var context = new StandardContext();
        context.setName(PATH);
        context.setPath(PATH);
        context.setDocBase(Files.createDirectory(directory.resolve("web")).toString());
        context.addLifecycleListener(new Tomcat.FixContextListener());
        var parent = getClass().getClassLoader();
        context.setParentClassLoader(parent);
        var loader = new WebappLoader();
        loader.setLoaderInstance(new TomcatEmbeddedWebappClassLoader(parent));
        loader.setDelegate(true);
        context.setLoader(loader);
        // Another name and path than the real site: neither site ever accepts a session of the other.
        context.setSessionCookieName("MEYU_DEMO");
        context.setSessionTimeout(180);
        var cookies = new Rfc6265CookieProcessor();
        cookies.setSameSiteCookies("lax");
        context.setCookieProcessor(cookies);
        var sessions = new StandardManager();
        sessions.setPathname(null);
        context.setManager(sessions);
        var error = new ErrorPage();
        error.setLocation("/error");
        context.addErrorPage(error);
        context.addServletContainerInitializer(new WsSci(), Set.of());
        context.addServletContainerInitializer((types, servlet) -> application = run(servlet, data), Set.of());
        site = context;
        main.getParent().addChild(context);
        if (!context.getState().isAvailable() || application == null) throw new IllegalStateException("The demo context did not start");
        LOG.info("DEMO_STARTED milliseconds={}", (System.nanoTime() - begin) / 1_000_000);
    }

    private ConfigurableApplicationContext run(ServletContext servlet, Path data) {
        servlet.setSessionTrackingModes(Set.of(SessionTrackingMode.COOKIE));
        servlet.getSessionCookieConfig().setHttpOnly(true);
        servlet.getSessionCookieConfig().setSecure(
            environment.getProperty("server.servlet.session.cookie.secure", Boolean.class, false));
        var demo = new SpringApplication(QuestApplication.class);
        demo.setEnvironment(isolatedEnvironment(environment, data));
        demo.setBannerMode(Banner.Mode.OFF);
        demo.setRegisterShutdownHook(false);
        // Logging belongs to the whole process; a closing demo must not reset it.
        demo.setListeners(demo.getListeners().stream().filter(item -> !(item instanceof LoggingApplicationListener)).toList());
        demo.addInitializers(new ServletContextApplicationContextInitializer(servlet));
        return demo.run();
    }

    /** Without the process environment, a secret added to the real site later cannot reach the demo either. */
    static ConfigurableEnvironment isolatedEnvironment(Environment real, Path data) {
        var environment = new StandardServletEnvironment();
        var sources = environment.getPropertySources();
        sources.remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        sources.remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
        var values = new HashMap<String, Object>(Map.of(
            "quest.demo.enabled", "false",
            "quest.demo.active", "true",
            "quest.data-dir", data.toString(),
            "quest.persistence.mode", "legacy",
            "quest.supabase.enabled", "false",
            "quest.cloud-backup.enabled", "false",
            "quest.teacher-access-code", "",
            "quest.backup.max-archive-bytes", "67108864",
            "quest.backup.max-uncompressed-bytes", "268435456",
            "QUEST_PUBLIC_ORIGIN", real.getProperty("QUEST_PUBLIC_ORIGIN", "")));
        sources.addFirst(new MapPropertySource("meyu-demo", values));
        environment.setActiveProfiles(real.getActiveProfiles());
        return environment;
    }

    @Scheduled(fixedDelay = 60_000)
    void stopWhenIdle() {
        var running = application;
        if (running == null || !idle(running)) return;
        worker.execute(() -> {
            if (application != running || !idle(running)) return;
            stop();
            LOG.info("DEMO_STOPPED");
        });
    }

    private boolean idle(ConfigurableApplicationContext running) {
        return running.isActive() && running.getBean(DemoVisits.class).idleFor().compareTo(idleLimit) >= 0;
    }

    private void stop() {
        var context = site;
        var running = application;
        site = null;
        application = null;
        try {
            if (context != null && context.getParent() != null) context.getParent().removeChild(context);
        } catch (RuntimeException failure) {
            LOG.warn("The demo context did not stop cleanly ({})", failure.getClass().getSimpleName());
        }
        if (running != null) running.close();
        if (directory != null) DataBackupService.cleanup(directory);
        directory = null;
    }

    @PreDestroy
    void close() throws InterruptedException {
        worker.execute(this::stop);
        worker.shutdown();
        if (!worker.awaitTermination(10, java.util.concurrent.TimeUnit.SECONDS)) LOG.warn("The demo is still stopping");
    }
}
