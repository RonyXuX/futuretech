package com.futuretech.service;

/** Small text rules shared by several services, so they are the same everywhere. */
public final class Text {

    private Text() {
    }

    /** Optional form fields: "  " or null is stored as null, anything else without the spaces around it. */
    public static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
