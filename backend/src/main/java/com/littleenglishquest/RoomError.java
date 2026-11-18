package com.littleenglishquest;

import org.springframework.http.HttpStatus;

final class RoomError extends RuntimeException {
    final HttpStatus status;
    final String code;

    RoomError(HttpStatus status, String code) {
        super(code);
        this.status = status;
        this.code = code;
    }
}
