package com.futuretech.dto.admin;

/** A finished export: the download's file name and the CSV bytes. */
public record CsvFile(String filename, byte[] content) {
}
