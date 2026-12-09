package com.futuretech.service;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Builds a CSV file (RFC 4180: commas, "quoted" when needed, CRLF line ends) that Excel and Google Sheets open directly.
 * Two Excel traps are handled here:
 * - accents: the file starts with a UTF-8 byte order mark, or Excel reads "José" as "JosÃ©";
 * - CSV injection: text starting with = + - @ (or a tab / carriage return) would run as a formula when the file is opened
 *   (a customer named "=HYPERLINK(...)"), so such text gets a ' in front. Numbers are written as they are.
 */
public class CsvWriter {

    private static final char BYTE_ORDER_MARK = '\uFEFF';
    private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final StringBuilder out = new StringBuilder().append(BYTE_ORDER_MARK);

    /** An empty values list writes an empty line (a gap between sections). */
    public CsvWriter row(Object... values) {
        for (int i = 0; i < values.length; i++) {
            if (i > 0) {
                out.append(',');
            }
            out.append(cell(values[i]));
        }
        out.append("\r\n");
        return this;
    }

    public byte[] toBytes() {
        return out.toString().getBytes(StandardCharsets.UTF_8);
    }

    static String cell(Object value) {
        return switch (value) {
            case null -> "";
            case BigDecimal number -> number.toPlainString();
            case Number number -> number.toString();
            case Boolean flag -> flag ? "Yes" : "No";
            case LocalDateTime time -> time.format(DATE_TIME);
            case LocalDate date -> date.toString();
            default -> text(value.toString());
        };
    }

    private static String text(String value) {
        String safe = startsLikeFormula(value) ? "'" + value : value;
        boolean needsQuotes = safe.contains(",") || safe.contains("\"") || safe.contains("\n") || safe.contains("\r");
        return needsQuotes ? '"' + safe.replace("\"", "\"\"") + '"' : safe;
    }

    private static boolean startsLikeFormula(String value) {
        return !value.isEmpty() && "=+-@\t\r".indexOf(value.charAt(0)) >= 0;
    }
}
