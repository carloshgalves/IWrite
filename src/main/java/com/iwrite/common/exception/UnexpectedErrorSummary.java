package com.iwrite.common.exception;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Exception types from the outermost to the root cause, the SQL state if any, and where in IWrite it broke. */
final class UnexpectedErrorSummary {

    private static final int MAX_CAUSES = 8;
    private static final int MAX_FRAMES = 5;

    private UnexpectedErrorSummary() {
    }

    static String of(Throwable failure) {
        List<String> types = new ArrayList<>();
        String sqlState = "";
        List<String> frames = List.of();
        // Bounded rather than followed to the end: a cause chain can be circular.
        for (Throwable cause = failure; cause != null && types.size() < MAX_CAUSES; cause = cause.getCause()) {
            types.add(cause.getClass().getName());
            if (cause instanceof SQLException sql && sql.getSQLState() != null) {
                sqlState = " sqlState=" + sql.getSQLState();
            }
            List<String> own = applicationFrames(cause);
            if (!own.isEmpty()) {
                // The deepest cause that passed through IWrite is the closest to the real defect.
                frames = own;
            }
        }
        return String.join(" <- ", types) + sqlState + " at " + frames;
    }

    private static List<String> applicationFrames(Throwable cause) {
        return Arrays.stream(cause.getStackTrace())
                // Line numbers below zero belong to generated proxies, which say nothing about the code.
                .filter(frame -> frame.getClassName().startsWith("com.iwrite.") && frame.getLineNumber() > 0)
                .limit(MAX_FRAMES)
                .map(frame -> frame.getClassName().substring("com.iwrite.".length())
                        + "." + frame.getMethodName() + ":" + frame.getLineNumber())
                .toList();
    }
}
