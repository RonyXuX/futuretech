package com.futuretech.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;

import org.junit.jupiter.api.Test;

class CsvWriterTest {

    private static String text(CsvWriter csv) {
        return new String(csv.toBytes(), StandardCharsets.UTF_8);
    }

    @Test
    void startsWithTheByteOrderMark_soExcelReadsAccents() {
        byte[] bytes = new CsvWriter().row("José").toBytes();
        assertThat(bytes[0]).isEqualTo((byte) 0xEF);
        assertThat(bytes[1]).isEqualTo((byte) 0xBB);
        assertThat(bytes[2]).isEqualTo((byte) 0xBF);
        assertThat(text(new CsvWriter().row("José"))).isEqualTo("\uFEFFJosé\r\n");
    }

    @Test
    void plainValues_areWrittenAsTheyAre_separatedByCommas() {
        String csv = text(new CsvWriter().row("Dell", 3, new BigDecimal("1499.90"), true, false, null,
                LocalDate.parse("2026-12-09"), LocalDateTime.parse("2026-12-09T14:05:33")));
        assertThat(csv).isEqualTo("\uFEFFDell,3,1499.90,Yes,No,,2026-12-09,2026-12-09 14:05\r\n");
    }

    @Test
    void commasQuotesAndLineBreaks_areQuoted() {
        assertThat(CsvWriter.cell("Ryzen 5, boxed")).isEqualTo("\"Ryzen 5, boxed\"");
        assertThat(CsvWriter.cell("27\" monitor")).isEqualTo("\"27\"\" monitor\"");
        assertThat(CsvWriter.cell("line one\nline two")).isEqualTo("\"line one\nline two\"");
    }

    @Test
    void textThatLooksLikeAFormula_getsAQuoteInFront() {
        assertThat(CsvWriter.cell("=HYPERLINK(\"http://evil\",\"x\")")).isEqualTo("\"'=HYPERLINK(\"\"http://evil\"\",\"\"x\"\")\"");
        assertThat(CsvWriter.cell("+1 555")).isEqualTo("'+1 555");
        assertThat(CsvWriter.cell("-5")).isEqualTo("'-5");
        assertThat(CsvWriter.cell("@SUM(A1)")).isEqualTo("'@SUM(A1)");
        assertThat(CsvWriter.cell("\tcmd")).isEqualTo("'\tcmd");
    }

    @Test
    void numbers_areNeverChanged_evenNegativeOnes() {
        assertThat(CsvWriter.cell(-5)).isEqualTo("-5");
        assertThat(CsvWriter.cell(new BigDecimal("-12.50"))).isEqualTo("-12.50");
    }
}
