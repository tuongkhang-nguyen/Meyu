package com.littleenglishquest;

import static com.littleenglishquest.RoomController.created;
import static com.littleenglishquest.RoomController.ok;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/pupils")
class PupilController {
    record CreateRequest(String name, String note, String gender, Pupil.State state) {}
    record DescribeRequest(UUID revision, String name, String note, boolean archived) {}
    record StateRequest(UUID revision, Pupil.State state) {}

    private final TeacherSessions teachers;
    private final PupilStore pupils;

    PupilController(TeacherSessions teachers, PupilStore pupils) {
        this.teachers = teachers;
        this.pupils = pupils;
    }

    @GetMapping
    ResponseEntity<List<Pupil>> list(HttpServletRequest request) {
        teachers.requireTeacher(request);
        return ok(pupils.list());
    }

    @GetMapping("/{id}")
    ResponseEntity<Pupil> get(HttpServletRequest request, @PathVariable UUID id) {
        teachers.requireTeacher(request);
        return ok(pupils.get(id));
    }

    @PostMapping
    ResponseEntity<Pupil> create(HttpServletRequest request, @RequestBody CreateRequest body) {
        requireMutation(request);
        return created(pupils.create(body.name(), body.note(), body.gender(), body.state()));
    }

    @PostMapping("/{id}")
    ResponseEntity<Pupil> describe(HttpServletRequest request, @PathVariable UUID id, @RequestBody DescribeRequest body) {
        requireMutation(request);
        return ok(pupils.describe(id, body.revision(), body.name(), body.note(), body.archived()));
    }

    @PostMapping("/{id}/state")
    ResponseEntity<Pupil> saveState(HttpServletRequest request, @PathVariable UUID id, @RequestBody StateRequest body) {
        requireMutation(request);
        return ok(pupils.saveState(id, body.revision(), body.state()));
    }

    @PostMapping("/{id}/gift")
    ResponseEntity<Pupil> gift(HttpServletRequest request, @PathVariable UUID id) {
        requireMutation(request);
        return ok(pupils.gift(id));
    }

    private void requireMutation(HttpServletRequest request) {
        OriginPolicy.require(request);
        teachers.requireTeacher(request);
    }
}
