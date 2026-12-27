package com.littleenglishquest;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.io.IOException;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(properties = {"quest.teacher-access-code=test-access-code", "quest.round-preview-time=0s"})
@AutoConfigureMockMvc
class RoomControllerTest {
    @Autowired MockMvc mvc;
    @Autowired JsonMapper json;
    @Autowired RoomService rooms;
    @Autowired org.springframework.scheduling.TaskScheduler background;

    @Test
    void aSlowDatabaseDoesNotStopTheRaces() throws Exception {
        // Saving stars and reloading from Supabase can both wait for the network while races move four times a second.
        var database = new java.util.concurrent.CountDownLatch(1);
        var waiting = new java.util.concurrent.CountDownLatch(2);
        var raceMoved = new java.util.concurrent.CountDownLatch(1);
        try {
            for (int i = 0; i < 2; i++) background.schedule(() -> {
                waiting.countDown();
                try { database.await(); } catch (InterruptedException stopped) { Thread.currentThread().interrupt(); }
            }, Instant.now());
            assertThat(waiting.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            background.schedule(raceMoved::countDown, Instant.now());
            assertThat(raceMoved.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
        } finally { database.countDown(); }
    }

    @Test
    void adventureLearningReportIsOnlyAvailableToTheAuthenticatedRoomTeacher() throws Exception {
        var teacher = new MockHttpSession();
        var otherTeacher = new MockHttpSession();
        var child = new MockHttpSession();
        for (var session : List.of(teacher, otherTeacher)) {
            mvc.perform(roomPost("/api/teacher-session", session, "{\"accessCode\":\"test-access-code\"}")
                .with(request -> { request.setRemoteAddr("192.0.2.137"); return request; })).andExpect(status().isOk());
        }
        var cards = List.of(new Lesson.Card("rabbit", "Thỏ", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""),
            new Lesson.Card("cow", "Bò", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a3"), ""));
        var deck = WordRace.build(cards, cards, 3,
            new WordRace.Settings(WordRace.Mode.CUSTOM, java.util.Set.of(WordRace.Type.PICTURE_WORD), WordRace.Gameplay.ADVENTURE), List.of());
        var lobby = (RoomView.Teacher) rooms.create(teacher.getId(), deck);
        String code = lobby.room().code();
        UUID run = lobby.room().gameId();
        String base = "/api/rooms/" + code;
        mvc.perform(roomPost(base + "/join", child, "{\"avatar\":\"rabbit\",\"name\":\"An\"}")).andExpect(status().isOk());
        rooms.command(code, teacher.getId(), RoomService.Command.START, null, null, null, null, run);
        mvc.perform(get(base)).andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("guest"))
            .andExpect(jsonPath("$.room.race").doesNotExist())
            .andExpect(jsonPath("$.room.timing").doesNotExist())
            .andExpect(jsonPath("$.players").doesNotExist())
            .andExpect(jsonPath("$.round").doesNotExist());
        String report = base + "/word-race/learning/" + run;
        mvc.perform(get(report).session(teacher)).andExpect(status().isNotFound());
        rooms.command(code, teacher.getId(), RoomService.Command.RACE_FINISH, null, null, null, null, run);
        mvc.perform(get(report).session(teacher)).andExpect(status().isOk())
            .andExpect(jsonPath("$.runId").value(run.toString()))
            .andExpect(jsonPath("$.questions.originals.notEvaluated").value(2))
            .andExpect(jsonPath("$.learningTargets[0].originalAttempts").isEmpty());
        mvc.perform(get(report).session(otherTeacher)).andExpect(status().isForbidden());
        mvc.perform(get(report).session(child)).andExpect(status().isForbidden());
        mvc.perform(get(base).session(child)).andExpect(status().isOk())
            .andExpect(jsonPath("$.victorySummary.completion").value("ENDED_EARLY"))
            .andExpect(jsonPath("$.learningSummary").doesNotExist())
            .andExpect(jsonPath("$.answer").doesNotExist())
            .andExpect(jsonPath("$.result").doesNotExist());
    }

    @Test
    void imageMetadataRequiresTeacherAndLimitsBatchSize() throws Exception {
        String endpoint = "/api/lessons/images/metadata";
        String missing = UUID.randomUUID().toString();
        mvc.perform(get(endpoint).param("ids", missing)).andExpect(status().isForbidden());
        var teacher = new MockHttpSession();
        mvc.perform(roomPost("/api/teacher-session", teacher, "{\"accessCode\":\"test-access-code\"}")
            .with(request -> { request.setRemoteAddr("192.0.2.138"); return request; })).andExpect(status().isOk());
        mvc.perform(get(endpoint).session(teacher).param("ids", missing))
            .andExpect(status().isOk()).andExpect(jsonPath("$['" + missing + "'].status").value("MISSING"));
        String[] tooMany = java.util.stream.IntStream.range(0, 41).mapToObj(i -> UUID.randomUUID().toString()).toArray(String[]::new);
        mvc.perform(get(endpoint).session(teacher).param("ids", tooMany)).andExpect(status().isBadRequest());
    }

    @Test
    void missingRoomDoesNotCreateBrowserSession() throws Exception {
        var result = mvc.perform(get("/api/rooms/11111111")).andExpect(status().isNotFound()).andReturn();
        assertThat(result.getRequest().getSession(false)).isNull();
        var join = mvc.perform(post("/api/rooms/11111111/join").header("Origin", "http://localhost")
            .contentType(MediaType.APPLICATION_JSON).content("{\"avatar\":\"rabbit\",\"name\":\"An\"}"))
            .andExpect(status().isNotFound()).andReturn();
        assertThat(join.getRequest().getSession(false)).isNull();
    }

    @Test
    void failedSocketSendImmediatelyRemovesPresence() throws IOException {
        var service = mock(RoomService.class);
        var socket = mock(WebSocketSession.class);
        String code = "ABCDEFGH";
        when(socket.getUri()).thenReturn(URI.create("ws://localhost/ws/rooms/" + code));
        when(socket.getId()).thenReturn("socket-1");
        when(socket.getAttributes()).thenReturn(Map.of("browserSession", "child"));
        when(service.snapshot(code, "child")).thenReturn(mock(RoomView.Child.class));
        doNothing().doThrow(new IOException()).when(socket).sendMessage(any());
        var handler = new RoomSockets(service, json);

        handler.afterConnectionEstablished(socket);
        handler.handleTextMessage(socket, new TextMessage("sync"));
        handler.afterConnectionClosed(socket, CloseStatus.SERVER_ERROR);

        verify(service).socketPresence(code, "child", "socket-1", false);
        verify(socket).close(CloseStatus.SERVER_ERROR);
    }

    @Test
    void roomEntryLimitExpiresWithoutCreatingBrowserSessions() {
        var clock = mock(Clock.class);
        Instant start = Instant.parse("2026-01-01T00:00:00Z");
        when(clock.instant()).thenReturn(start);
        var sessions = new TeacherSessions("test-access-code", false, "127.0.0.1", "none", clock);
        var request = new MockHttpServletRequest();
        for (int i = 0; i < 120; i++) sessions.checkRoomEntry(request);
        assertThatThrownBy(() -> sessions.checkRoomEntry(request)).hasMessage("ROOM_ENTRY_LIMIT");
        assertThat(request.getSession(false)).isNull();
        when(clock.instant()).thenReturn(start.plusSeconds(60));
        sessions.checkRoomEntry(request);
    }

    @Test
    void closingRoomFreesAnActiveRoomSlotForItsOwner() throws Exception {
        var teacher = new MockHttpSession();
        String payload = "{\"accessCode\":\"test-access-code\"}";
        String activeRoom = null;
        for (int i = 0; i < 8; i++) {
            var result = mvc.perform(teacherPost("/api/rooms", teacher, payload)).andExpect(status().isCreated()).andReturn();
            activeRoom = json.readTree(result.getResponse().getContentAsString()).path("room").path("code").asText();
        }
        mvc.perform(teacherPost("/api/rooms", teacher, payload)).andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.code").value("ROOM_CREATE_LIMIT"));
        var lobby = (RoomView.Teacher) rooms.snapshot(activeRoom, teacher.getId());
        rooms.command(activeRoom, teacher.getId(), RoomService.Command.CLOSE, null, null, null, null, lobby.room().gameId());
        mvc.perform(teacherPost("/api/rooms", teacher, payload)).andExpect(status().isCreated());
    }

    @Test
    void bothTeacherRoutesShareTheBrowserLimitAndAllowColleaguesOnTheSameNetwork() throws Exception {
        String wrong = "{\"accessCode\":\"typo\"}";
        String right = "{\"accessCode\":\"test-access-code\"}";
        for (int i = 0; i < 8; i++) {
            var colleague = new MockHttpSession();
            mvc.perform(teacherPost("/api/teacher-session", colleague, wrong)).andExpect(status().isForbidden());
            mvc.perform(teacherPost("/api/rooms", colleague, wrong)).andExpect(status().isForbidden());
            mvc.perform(teacherPost("/api/teacher-session", colleague, right)).andExpect(status().isOk());
        }
        var repeated = new MockHttpSession();
        for (int i = 0; i < 5; i++) {
            String route = i % 2 == 0 ? "/api/rooms" : "/api/teacher-session";
            mvc.perform(teacherPost(route, repeated, wrong)).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("TEACHER_ACCESS_CODE"));
        }
        for (String route : List.of("/api/rooms", "/api/teacher-session")) {
            mvc.perform(teacherPost(route, repeated, right)).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TEACHER_ACCESS_LIMIT"));
        }
        mvc.perform(teacherPost("/api/teacher-session", new MockHttpSession(), right)).andExpect(status().isOk());
    }

    @Test
    void networkLimitExpiresForFreshAndExistingBrowsers() {
        var clock = mock(Clock.class);
        Instant start = Instant.parse("2026-01-01T00:00:00Z");
        when(clock.instant()).thenReturn(start);
        var sessions = new TeacherSessions("test-access-code", false, "127.0.0.1", "none", clock);
        var repeated = new MockHttpServletRequest();
        for (int i = 0; i < 5; i++) {
            assertThatThrownBy(() -> sessions.unlock(repeated, "typo")).hasMessage("TEACHER_ACCESS_CODE");
        }
        assertThatThrownBy(() -> sessions.unlock(repeated, "test-access-code")).hasMessage("TEACHER_ACCESS_LIMIT");
        for (int i = 0; i < 55; i++) {
            var request = new MockHttpServletRequest();
            assertThatThrownBy(() -> sessions.unlock(request, "typo")).hasMessage("TEACHER_ACCESS_CODE");
        }
        var fresh = new MockHttpServletRequest();
        assertThatThrownBy(() -> sessions.unlock(fresh, "test-access-code")).hasMessage("TEACHER_ACCESS_LIMIT");
        when(clock.instant()).thenReturn(start.plus(Duration.ofMinutes(1)));
        sessions.unlock(fresh, "test-access-code");
        sessions.unlock(repeated, "test-access-code");
    }

    @Test
    void blankTeacherCodeRequiresExplicitLoopbackDevelopment() {
        var request = new MockHttpServletRequest();
        request.addHeader("Host", "localhost");
        request.addHeader("X-Forwarded-Host", "localhost");
        for (var sessions : List.of(
            new TeacherSessions("", false, "127.0.0.1", "none", Clock.systemUTC()),
            new TeacherSessions("  ", true, "0.0.0.0", "none", Clock.systemUTC()),
            new TeacherSessions("", true, "127.0.0.1", "framework", Clock.systemUTC()))) {
            assertThat(sessions.needsCode()).isTrue();
            assertThatThrownBy(() -> sessions.unlock(request, "")).hasMessage("TEACHER_ACCESS_UNCONFIGURED");
            assertThat(sessions.isTeacher(request)).isFalse();
        }
        var local = new TeacherSessions("", true, "127.0.0.1", "none", Clock.systemUTC());
        assertThat(local.needsCode()).isFalse();
        local.unlock(request, "");
        assertThat(local.isTeacher(request)).isTrue();
    }

    @Test
    void staleLessonUpdatesAndRoomCreationReturnConflict() throws Exception {
        var teacher = new MockHttpSession();
        mvc.perform(teacherPost("/api/teacher-session", teacher, "{\"accessCode\":\"test-access-code\"}"))
            .andExpect(status().isOk());
        var draft = new Lesson.Draft("Weather", "", List.of(
            new Lesson.Card("sunny", "Nang", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), ""),
            new Lesson.Card("rainy", "Mua", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a2"), "")));
        var header = DataMaintenance.GENERATION_HEADER;
        String generation = mvc.perform(get("/api/lessons").session(teacher)).andExpect(status().isOk())
            .andReturn().getResponse().getHeader(header);
        var created = mvc.perform(teacherPost("/api/lessons", teacher, json.writeValueAsString(draft)).header(header, generation))
            .andExpect(status().isCreated()).andReturn();
        JsonNode lesson = json.readTree(created.getResponse().getContentAsString());
        String path = "/api/lessons/" + lesson.path("id").asText();
        long revision = lesson.path("revision").asLong();
        try {
            var changed = new Lesson.Draft(draft.name(), "Latest edit", draft.cards());
            mvc.perform(teacherPost(path, teacher, json.writeValueAsString(Map.of("draft", changed, "revision", revision)))
                .header(header, generation))
                .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value((int) revision + 1));
            mvc.perform(teacherPost(path, teacher, json.writeValueAsString(Map.of("draft", draft, "revision", revision)))
                .header(header, generation))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("LESSON_CHANGED"));
            mvc.perform(teacherPost(path + "/rooms", teacher, json.writeValueAsString(Map.of(
                "draft", draft, "revision", revision, "mode", "LISTEN_PICTURE", "choiceCount", 2, "teacherName", "Mai")))
                .header(header, generation))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("LESSON_CHANGED"));
            mvc.perform(get(path).session(teacher)).andExpect(status().isOk())
                .andExpect(jsonPath("$.draft.note").value("Latest edit"));
            mvc.perform(teacherPost(path + "/delete", teacher, "{}").header(header, generation))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("LESSON_CHANGED"));
            mvc.perform(teacherPost(path + "/delete", teacher, "{\"revision\":" + revision + "}").header(header, generation))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("LESSON_CHANGED"));
            mvc.perform(teacherPost(path + "/delete", teacher, "{\"revision\":" + (revision + 1) + "}").header(header, "obsolete"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STORAGE_GENERATION_CONFLICT"));
        } finally {
            mvc.perform(teacherPost(path + "/delete", teacher, "{\"revision\":" + (revision + 1) + "}").header(header, generation))
                .andExpect(status().isOk());
        }
    }

    @Test
    void protectsCreationRoomCommandsAndRoleSpecificPayloads() throws Exception {
        mvc.perform(post("/api/rooms").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("ORIGIN_DENIED"));
        mvc.perform(post("/api/rooms").header("Origin", "http://other.example")
                .contentType(MediaType.APPLICATION_JSON).content("{\"accessCode\":\"test-access-code\"}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("ORIGIN_DENIED"));
        mvc.perform(post("/api/rooms").header("Origin", "http://localhost")
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("TEACHER_ACCESS_CODE"));

        var teacher = new MockHttpSession();
        var child = new MockHttpSession();
        var friend = new MockHttpSession();
        var created = mvc.perform(post("/api/rooms").header("Origin", "http://localhost").session(teacher)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"accessCode\":\"test-access-code\",\"teacherName\":\"  Mai Phương  \"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.role").value("teacher"))
            .andExpect(jsonPath("$.room.teacherName").value("Mai Phương")).andReturn();
        String root = "/api/rooms/" + json.readTree(created.getResponse().getContentAsString()).path("room").path("code").asText();
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.role").value("guest"))
            .andExpect(jsonPath("$.players").doesNotExist());
        mvc.perform(post(root + "/commands").header("Origin", "http://localhost")
                .contentType(MediaType.APPLICATION_JSON).content("{\"command\":\"CLOSE\"}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("TEACHER_ONLY"));
        mvc.perform(post(root + "/join").header("Origin", "http://localhost").session(child)
                .contentType(MediaType.APPLICATION_JSON).content("{\"avatar\":\"rabbit\",\"name\":\"\\u200b\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("PLAYER_NAME_REQUIRED"));
        mvc.perform(post(root + "/join").header("Origin", "http://localhost").session(child)
                .contentType(MediaType.APPLICATION_JSON).content("{\"avatar\":\"rabbit\",\"name\":\"  Tú Anh  \"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Tú Anh"));
        mvc.perform(post(root + "/join").header("Origin", "http://localhost").session(friend)
                .contentType(MediaType.APPLICATION_JSON).content("{\"avatar\":\"pig\",\"name\":\"Gia Bảo\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Gia Bảo"));
        mvc.perform(post(root + "/join").header("Origin", "http://localhost").session(child)
                .contentType(MediaType.APPLICATION_JSON).content("{\"avatar\":\"goat\",\"name\":\"Tú\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Tú Anh"))
            .andExpect(jsonPath("$.avatar").value("rabbit"));
        mvc.perform(post(root + "/commands").header("Origin", "http://localhost").session(child)
                .contentType(MediaType.APPLICATION_JSON).content("{\"command\":\"START\"}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("TEACHER_ONLY"));

        var started = mvc.perform(post(root + "/commands").header("Origin", "http://localhost").session(teacher)
                .contentType(MediaType.APPLICATION_JSON).content("{\"command\":\"START\"}"))
            .andExpect(status().isOk()).andReturn();
        JsonNode startedView = json.readTree(started.getResponse().getContentAsString());
        JsonNode round = startedView.path("round");
        String prompt = startedView.path("prompt").asText();
        String answer = GameDeck.prepare(GameDeck.Mode.FARM, null).questions().stream()
            .filter(question -> question.prompt().equals(prompt)).findFirst().orElseThrow().answer();
        String wrong = answer.equals("cow") ? "duck" : "cow";
        String attempt = "\"roundId\":\"" + round.path("roundId").asText()
            + "\",\"attemptId\":\"" + round.path("attemptId").asText() + "\"";
        mvc.perform(post(root + "/choices").header("Origin", "http://localhost").session(friend)
                .contentType(MediaType.APPLICATION_JSON).content("{" + attempt + ",\"choice\":\"" + answer + "\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.selection").value(answer))
            .andExpect(jsonPath("$.correct").doesNotHaveJsonPath()).andExpect(jsonPath("$.room.stars").value(0))
            .andExpect(jsonPath("$.answer").doesNotExist()).andExpect(jsonPath("$.answerWord").doesNotExist());
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.role").value("child"))
            .andExpect(jsonPath("$.name").value("Tú Anh"))
            .andExpect(jsonPath("$.prompt").doesNotExist()).andExpect(jsonPath("$.players").doesNotExist())
            .andExpect(jsonPath("$.answer").doesNotExist()).andExpect(jsonPath("$.selection").doesNotExist())
            .andExpect(jsonPath("$.correct").doesNotExist())
            .andExpect(jsonPath("$.readiness[0].avatar").value("rabbit"))
            .andExpect(jsonPath("$.readiness[0].submitted").value(false))
            .andExpect(jsonPath("$.readiness[1].avatar").value("pig"))
            .andExpect(jsonPath("$.readiness[1].submitted").value(true))
            .andExpect(jsonPath("$.readiness[1].name").doesNotExist())
            .andExpect(jsonPath("$.readiness[1].selection").doesNotExist())
            .andExpect(jsonPath("$.readiness[1].correct").doesNotExist());
        mvc.perform(get(root).session(teacher)).andExpect(jsonPath("$.players[1].selectedWord").value(answer))
            .andExpect(jsonPath("$.players[1].correct").doesNotExist()).andExpect(jsonPath("$.answer").doesNotExist());
        mvc.perform(post(root + "/choices").header("Origin", "http://localhost").session(child)
                .contentType(MediaType.APPLICATION_JSON).content("{" + attempt + ",\"choice\":\"" + wrong + "\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.selection").value(wrong))
            .andExpect(jsonPath("$.correct").doesNotHaveJsonPath()).andExpect(jsonPath("$.players").doesNotExist())
            .andExpect(jsonPath("$.answer").doesNotExist()).andExpect(jsonPath("$.answerWord").doesNotExist())
            .andExpect(jsonPath("$.room.state").value("ROUND_OPEN")).andExpect(jsonPath("$.room.stars").value(0));
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.selection").value(wrong))
            .andExpect(jsonPath("$.correct").doesNotHaveJsonPath());
        mvc.perform(get(root).session(friend)).andExpect(jsonPath("$.selection").value(answer))
            .andExpect(jsonPath("$.correct").doesNotHaveJsonPath());
        mvc.perform(post(root + "/commands").header("Origin", "http://localhost").session(teacher)
                .contentType(MediaType.APPLICATION_JSON).content("{" + attempt + ",\"command\":\"REVEAL\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.room.stars").value(1));
        mvc.perform(get(root).session(teacher)).andExpect(jsonPath("$.players[0].name").value("Tú Anh"))
            .andExpect(jsonPath("$.players[0].selectedWord").value(wrong))
            .andExpect(jsonPath("$.players[1].name").value("Gia Bảo"))
            .andExpect(jsonPath("$.players[1].selection").value(answer))
            .andExpect(jsonPath("$.players[1].selectedWord").value(answer))
            .andExpect(jsonPath("$.players[1].correct").value(true));
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.answer").value(answer))
            .andExpect(jsonPath("$.answerWord").value(answer)).andExpect(jsonPath("$.selection").value(wrong))
            .andExpect(jsonPath("$.correct").value(false))
            .andExpect(jsonPath("$.players").doesNotExist()).andExpect(jsonPath("$.readiness").doesNotExist());
        mvc.perform(get(root).session(friend)).andExpect(jsonPath("$.correct").value(true));
        mvc.perform(get("/api/rooms/A2345678")).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("ROOM_NOT_FOUND"));
    }

    @Test
    void requiresANameBeforeJoinAndAppliesPlayerMutationsToTheRightSessions() throws Exception {
        var teacher = new MockHttpSession();
        var child = new MockHttpSession();
        var created = mvc.perform(roomPost("/api/rooms", teacher, "{\"accessCode\":\"test-access-code\"}"))
            .andExpect(status().isCreated()).andReturn();
        String root = "/api/rooms/" + json.readTree(created.getResponse().getContentAsString()).path("room").path("code").asText();
        mvc.perform(roomPost(root + "/join", child, "{\"avatar\":\"rabbit\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("PLAYER_NAME_REQUIRED"));
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.role").value("guest"));
        mvc.perform(roomPost(root + "/join", child, "{\"avatar\":\"rabbit\",\"name\":\" Mai \"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Mai"));
        mvc.perform(roomPost(root + "/avatar", child, "{\"avatar\":\"goat\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.avatar").value("goat"));
        mvc.perform(roomPost(root + "/name", child, "{\"name\":\"Linh\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Linh"));
        mvc.perform(roomPost(root + "/players/goat/name", child, "{\"name\":\"An\"}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("TEACHER_ONLY"));
        mvc.perform(roomPost(root + "/players/goat/name", teacher, "{\"name\":\"An\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.players[0].name").value("An"));
        mvc.perform(roomPost(root + "/commands", teacher, "{\"command\":\"KICK\",\"avatar\":\"goat\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.players").isEmpty());
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.role").value("guest"))
            .andExpect(jsonPath("$.reason").value("PLAYER_REMOVED"));
        mvc.perform(roomPost(root + "/join", child, "{\"avatar\":\"pig\",\"name\":\"   \"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("PLAYER_NAME_REQUIRED"));
        mvc.perform(roomPost(root + "/join", child, "{\"avatar\":\"pig\",\"name\":\"An\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.avatar").value("pig"))
            .andExpect(jsonPath("$.name").value("An")).andExpect(jsonPath("$.reason").doesNotExist());
    }

    @Test
    void revealConfigurationSurvivesReconnectAndCanBeChangedFromTheLobby() throws Exception {
        var teacher = new MockHttpSession();
        var created = mvc.perform(teacherPost("/api/rooms", teacher,
            "{\"accessCode\":\"test-access-code\",\"autoReveal\":true}"))
            .andExpect(status().isCreated()).andReturn();
        var room = json.readTree(created.getResponse().getContentAsString()).path("room");
        String path = "/api/rooms/" + room.path("code").asText() + "/game";
        mvc.perform(get(path).session(teacher)).andExpect(status().isOk()).andExpect(jsonPath("$.autoReveal").value(true));
        mvc.perform(teacherPost(path, teacher, "{\"gameId\":\"" + room.path("gameId").asText() +
            "\",\"mode\":\"FARM\",\"choiceCount\":3,\"introduceWords\":false,\"autoReveal\":false}"))
            .andExpect(status().isOk());
        mvc.perform(get(path).session(teacher)).andExpect(status().isOk()).andExpect(jsonPath("$.autoReveal").value(false));
    }

    @Test
    void childPayloadReleasesAnswerDetailsOnlyAfterReveal() throws Exception {
        var teacher = new MockHttpSession();
        var child = new MockHttpSession();
        var image = new Lesson.Picture(Lesson.PictureKind.UPLOAD, UUID.randomUUID().toString());
        var deck = GameDeck.build(GameDeck.Mode.MEANING_WORD, 2, List.of(
            new Lesson.Card("rainy", "Có mưa", image, "It is rainy today."),
            new Lesson.Card("sunny", "Có nắng", new Lesson.Picture(Lesson.PictureKind.UPLOAD, UUID.randomUUID().toString()),
                "It is sunny today.")), false);
        var view = (RoomView.Teacher) rooms.create(teacher.getId(), deck);
        String code = view.room().code();
        String root = "/api/rooms/" + code;
        mvc.perform(roomPost(root + "/join", child, "{\"avatar\":\"rabbit\",\"name\":\"An\"}"))
            .andExpect(status().isOk());
        var started = (RoomView.Teacher) rooms.command(code, teacher.getId(), RoomService.Command.START, null, null);
        var card = deck.cards().stream().filter(item -> item.word().equals(started.prompt())).findFirst().orElseThrow();
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.room.state").value("ROUND_OPEN"))
            .andExpect(jsonPath("$.answer").doesNotExist()).andExpect(jsonPath("$.answerWord").doesNotExist())
            .andExpect(jsonPath("$.answerMeaning").doesNotExist()).andExpect(jsonPath("$.answerPrompt").doesNotExist())
            .andExpect(jsonPath("$.answerPicture").doesNotExist()).andExpect(jsonPath("$.correct").doesNotExist())
            .andExpect(jsonPath("$.spokenPrompt").doesNotExist());
        mvc.perform(get(root + "/images/" + card.picture().value()).session(child)).andExpect(status().isNotFound());
        rooms.command(code, teacher.getId(), RoomService.Command.REVEAL, started.round().roundId(), started.round().attemptId());
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.room.state").value("ROUND_REVEALED"))
            .andExpect(jsonPath("$.answerWord").value(card.word())).andExpect(jsonPath("$.answerMeaning").value(card.meaning()))
            .andExpect(jsonPath("$.answerPrompt").value(card.readPrompt()))
            .andExpect(jsonPath("$.answerPicture.value").value(card.picture().value())).andExpect(jsonPath("$.correct").doesNotExist());
        rooms.requireRoundImage(code, child.getId(), UUID.fromString(card.picture().value()));
    }

    @Test
    void teacherCanToggleTheWrittenReadingPromptWhileChildrenCanStillHearIt() throws Exception {
        var teacher = new MockHttpSession();
        var child = new MockHttpSession();
        var deck = GameDeck.build(GameDeck.Mode.LISTEN_PICTURE, 2, List.of(
            new Lesson.Card("rainy", "Có mưa", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a1"), "It is rainy today."),
            new Lesson.Card("sunny", "Có nắng", new Lesson.Picture(Lesson.PictureKind.ANIMAL, "a2"), null)), false);
        var created = (RoomView.Teacher) rooms.create(teacher.getId(), deck);
        String code = created.room().code();
        String root = "/api/rooms/" + code;
        mvc.perform(roomPost(root + "/join", child, "{\"avatar\":\"rabbit\",\"name\":\"An\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.room.showReadingPrompt").value(true));
        var started = (RoomView.Teacher) rooms.command(code, teacher.getId(), RoomService.Command.START, null, null);
        String settings = "{\"showReadingPrompt\":false}";
        mvc.perform(roomPost(root + "/settings", child, settings))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("TEACHER_ONLY"));
        mvc.perform(roomPost(root + "/settings", teacher, "{}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(roomPost(root + "/settings", teacher, settings))
            .andExpect(status().isOk()).andExpect(jsonPath("$.room.showReadingPrompt").value(false))
            .andExpect(jsonPath("$.room.revision").value(started.room().revision() + 1));
        mvc.perform(roomPost(root + "/settings", teacher, settings))
            .andExpect(status().isOk()).andExpect(jsonPath("$.room.revision").value(started.room().revision() + 1));
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.room.showReadingPrompt").value(false))
            .andExpect(jsonPath("$.spokenPrompt").value(started.prompt()))
            .andExpect(jsonPath("$.answer").doesNotExist()).andExpect(jsonPath("$.answerPrompt").doesNotExist());
    }

    @Test
    void onlyTheTeacherReceivesTheFinishedReportAndCanCopyVocabulary() throws Exception {
        var teacher = new MockHttpSession();
        var child = new MockHttpSession();
        var friend = new MockHttpSession();
        var deck = GameDeck.prepare(GameDeck.Mode.FARM, null);
        var created = (RoomView.Teacher) rooms.create(teacher.getId(), deck);
        String code = created.room().code();
        String root = "/api/rooms/" + code;
        mvc.perform(roomPost(root + "/join", child, "{\"avatar\":\"rabbit\",\"name\":\"An\"}"))
            .andExpect(status().isOk());
        mvc.perform(roomPost(root + "/join", friend, "{\"avatar\":\"cow\",\"name\":\"Bảo\"}"))
            .andExpect(status().isOk());
        var view = (RoomView.Teacher) rooms.command(code, teacher.getId(), RoomService.Command.START, null, null);
        mvc.perform(get(root).session(teacher)).andExpect(jsonPath("$.report").doesNotExist());
        for (int index = 0; index < 3; index++) {
            var round = view.round();
            rooms.command(code, teacher.getId(), RoomService.Command.REVEAL, round.roundId(), round.attemptId());
            view = (RoomView.Teacher) rooms.command(code, teacher.getId(), RoomService.Command.NEXT, round.roundId(), round.attemptId());
        }
        mvc.perform(get(root).session(teacher)).andExpect(jsonPath("$.report.totalWords").value(3))
            .andExpect(jsonPath("$.report.players[1].name").value("Bảo"))
            .andExpect(jsonPath("$.report.players[1].joinedAt").isString());
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.room.state").value("FINISHED"))
            .andExpect(jsonPath("$.report").doesNotExist())
            .andExpect(jsonPath("$.players").doesNotExist());
        mvc.perform(get(root)).andExpect(jsonPath("$.report").doesNotExist());
        mvc.perform(roomPost(root + "/review-lesson", child, "{}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("TEACHER_ONLY"));
        rooms.command(code, teacher.getId(), RoomService.Command.CLOSE, null, null);
        mvc.perform(get(root).session(teacher)).andExpect(jsonPath("$.report").doesNotExist());
    }

    @Test
    void screenEndpointsRequireTheOwnerAndPreservePupilSnapshots() throws Exception {
        var teacher = new MockHttpSession();
        var child = new MockHttpSession();
        var friend = new MockHttpSession();
        var created = (RoomView.Teacher) rooms.create(teacher.getId(), GameDeck.prepare(GameDeck.Mode.FARM, null));
        String code = created.room().code();
        String root = "/api/rooms/" + code;
        rooms.join(code, child.getId(), "rabbit", "An");
        rooms.join(code, friend.getId(), "duck", "Bảo");
        var player = ((RoomView.Teacher) rooms.snapshot(code, teacher.getId())).players().getFirst();
        String target = root + "/players/" + player.id();
        mvc.perform(get(root + "/screens").session(child)).andExpect(status().isForbidden());
        mvc.perform(get(target + "/screen").session(friend)).andExpect(status().isForbidden());
        mvc.perform(get(target + "/screen").session(teacher)).andExpect(status().isOk())
            .andExpect(jsonPath("$.view.name").value("An"));
    }

    private static MockHttpServletRequestBuilder roomPost(String url, MockHttpSession session, String body) {
        return post(url).header("Origin", "http://localhost").session(session)
            .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static MockHttpServletRequestBuilder teacherPost(String url, MockHttpSession session, String body) {
        return roomPost(url, session, body).with(request -> {
            request.setRemoteAddr("192.0.2.18");
            return request;
        });
    }
}
