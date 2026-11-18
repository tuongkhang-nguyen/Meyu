package com.littleenglishquest;

import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler(RoomError.class)
    ResponseEntity<Map<String, String>> roomError(RoomError error) {
        return ResponseEntity.status(error.status).cacheControl(CacheControl.noStore()).body(Map.of("code", error.code));
    }

    @ExceptionHandler(Lesson.Invalid.class)
    ResponseEntity<Map<String, Object>> invalidLesson(Lesson.Invalid error) {
        return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
            .body(Map.of("code", "LESSON_INVALID", "issues", error.issues));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
        MissingServletRequestPartException.class})
    ResponseEntity<Map<String, String>> invalidBody() {
        return roomError(new RoomError(HttpStatus.BAD_REQUEST, "INVALID_REQUEST"));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> uploadTooLarge() {
        return roomError(new RoomError(HttpStatus.PAYLOAD_TOO_LARGE, "IMAGE_SIZE"));
    }
}
