package com.futuretech.exception;

import java.util.List;

/** HTTP 422: the request is well-formed, but its content can't be worked on (e.g. optimizing a broken build). */
public class UnprocessableException extends RuntimeException {

    private final List<String> problems;

    public UnprocessableException(String message, List<String> problems) {
        super(message);
        this.problems = List.copyOf(problems);
    }

    public List<String> getProblems() {
        return problems;
    }
}
