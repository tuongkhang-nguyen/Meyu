package com.littleenglishquest;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(properties = {"quest.teacher-access-code=test-access-code", "quest.round-preview-time=0s"})
@AutoConfigureMockMvc
class RoomControllerTest {
    @Autowired MockMvc mvc;
    @Autowired JsonMapper json;
    @Autowired RoomService rooms;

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
        var sessions = new TeacherSessions("test-access-code", clock);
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
            .andExpect(status().isOk()).andExpect(jsonPath("$.prompt").value("Touch the duck!")).andReturn();
        JsonNode round = json.readTree(started.getResponse().getContentAsString()).path("round");
        String attempt = "\"roundId\":\"" + round.path("roundId").asText()
            + "\",\"attemptId\":\"" + round.path("attemptId").asText() + "\"";
        mvc.perform(post(root + "/choices").header("Origin", "http://localhost").session(friend)
                .contentType(MediaType.APPLICATION_JSON).content("{" + attempt + ",\"choice\":\"duck\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.selection").value("duck"))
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
        mvc.perform(get(root).session(teacher)).andExpect(jsonPath("$.players[1].selectedWord").value("duck"))
            .andExpect(jsonPath("$.players[1].correct").doesNotExist()).andExpect(jsonPath("$.answer").doesNotExist());
        mvc.perform(post(root + "/choices").header("Origin", "http://localhost").session(child)
                .contentType(MediaType.APPLICATION_JSON).content("{" + attempt + ",\"choice\":\"cow\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.selection").value("cow"))
            .andExpect(jsonPath("$.correct").doesNotHaveJsonPath()).andExpect(jsonPath("$.players").doesNotExist())
            .andExpect(jsonPath("$.answer").doesNotExist()).andExpect(jsonPath("$.answerWord").doesNotExist())
            .andExpect(jsonPath("$.room.state").value("ROUND_OPEN")).andExpect(jsonPath("$.room.stars").value(0));
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.selection").value("cow"))
            .andExpect(jsonPath("$.correct").doesNotHaveJsonPath());
        mvc.perform(get(root).session(friend)).andExpect(jsonPath("$.selection").value("duck"))
            .andExpect(jsonPath("$.correct").doesNotHaveJsonPath());
        mvc.perform(post(root + "/commands").header("Origin", "http://localhost").session(teacher)
                .contentType(MediaType.APPLICATION_JSON).content("{" + attempt + ",\"command\":\"REVEAL\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.room.stars").value(1));
        mvc.perform(get(root).session(teacher)).andExpect(jsonPath("$.players[0].name").value("Tú Anh"))
            .andExpect(jsonPath("$.players[0].selectedWord").value("cow"))
            .andExpect(jsonPath("$.players[1].name").value("Gia Bảo"))
            .andExpect(jsonPath("$.players[1].selection").value("duck"))
            .andExpect(jsonPath("$.players[1].selectedWord").value("duck"))
            .andExpect(jsonPath("$.players[1].correct").value(true));
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.answer").value("duck"))
            .andExpect(jsonPath("$.answerWord").value("duck")).andExpect(jsonPath("$.selection").value("cow"))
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
    void childPayloadReleasesAnswerDetailsOnlyAfterReveal() throws Exception {
        var teacher = new MockHttpSession();
        var child = new MockHttpSession();
        var image = new Lesson.Picture(Lesson.PictureKind.UPLOAD, UUID.randomUUID().toString());
        var deck = GameDeck.build(GameDeck.Mode.MEANING_WORD, 2, List.of(
            new Lesson.Card("rainy", "Có mưa", image, "It is rainy today."),
            new Lesson.Card("sunny", "Có nắng", null, null)), false);
        var view = (RoomView.Teacher) rooms.create(teacher.getId(), deck);
        String code = view.room().code();
        String root = "/api/rooms/" + code;
        mvc.perform(roomPost(root + "/join", child, "{\"avatar\":\"rabbit\",\"name\":\"An\"}"))
            .andExpect(status().isOk());
        var started = (RoomView.Teacher) rooms.command(code, teacher.getId(), RoomService.Command.START, null, null);
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.room.state").value("ROUND_OPEN"))
            .andExpect(jsonPath("$.answer").doesNotExist()).andExpect(jsonPath("$.answerWord").doesNotExist())
            .andExpect(jsonPath("$.answerMeaning").doesNotExist()).andExpect(jsonPath("$.answerPrompt").doesNotExist())
            .andExpect(jsonPath("$.answerPicture").doesNotExist()).andExpect(jsonPath("$.correct").doesNotExist())
            .andExpect(jsonPath("$.spokenPrompt").doesNotExist());
        mvc.perform(get(root + "/images/" + image.value()).session(child)).andExpect(status().isNotFound());
        rooms.command(code, teacher.getId(), RoomService.Command.REVEAL, started.round().roundId(), started.round().attemptId());
        mvc.perform(get(root).session(child)).andExpect(jsonPath("$.room.state").value("ROUND_REVEALED"))
            .andExpect(jsonPath("$.answerWord").value("rainy")).andExpect(jsonPath("$.answerMeaning").value("Có mưa"))
            .andExpect(jsonPath("$.answerPrompt").value("It is rainy today."))
            .andExpect(jsonPath("$.answerPicture.value").value(image.value())).andExpect(jsonPath("$.correct").doesNotExist());
        rooms.requireRoundImage(code, child.getId(), UUID.fromString(image.value()));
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
            .andExpect(jsonPath("$.spokenPrompt").value("It is rainy today."))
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
    void screenEndpointsRequireTheOwnerAndProtectIndividualGuidance() throws Exception {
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
        String support = "{\"gameId\":\"" + created.room().gameId() + "\",\"action\":\"GUIDE\"}";
        mvc.perform(get(root + "/screens").session(child)).andExpect(status().isForbidden());
        mvc.perform(get(target + "/screen").session(friend)).andExpect(status().isForbidden());
        mvc.perform(roomPost(target + "/support", child, support)).andExpect(status().isForbidden());
        mvc.perform(post(target + "/support").session(teacher).contentType(MediaType.APPLICATION_JSON).content(support))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("ORIGIN_DENIED"));
        mvc.perform(roomPost(target + "/support", teacher, support)).andExpect(status().isOk())
            .andExpect(jsonPath("$.screenHelp").doesNotExist());
        mvc.perform(get(target + "/screen").session(teacher)).andExpect(status().isOk())
            .andExpect(jsonPath("$.view.name").value("An")).andExpect(jsonPath("$.view.screenHelp.action").value("GUIDE"));
        mvc.perform(get(root).session(friend)).andExpect(jsonPath("$.screenHelp").doesNotExist());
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
