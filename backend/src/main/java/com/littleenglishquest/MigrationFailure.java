package com.littleenglishquest;

final class MigrationFailure extends RuntimeException {
    MigrationFailure(String code) { super(code); }
}
