package com.iwrite.common.exception;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.sql.SQLException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;

/** An unexpected 500 must be diagnosable from the log alone, without the log repeating private content. */
class UnexpectedErrorLoggingTest {

    private static final String CANARY = "manuscript-canary";

    private final Logger logger = (Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
    private final MockMvc mockMvc = MockMvcBuilders.standaloneSetup(new FailingController())
            .setControllerAdvice(new GlobalExceptionHandler())
            .build();

    @BeforeEach
    void capture() {
        appender.start();
        logger.addAppender(appender);
    }

    @AfterEach
    void release() {
        logger.detachAppender(appender);
    }

    @Test
    void anUnexpectedErrorIsLoggedOnceWithRouteTypesSqlStateAndOrigin() throws Exception {
        mockMvc.perform(get("/failing/{id}", "id-canary"))
                .andExpect(status().isInternalServerError())
                .andExpect(content().string(not(containsString(CANARY))));

        assertThat(appender.list).singleElement().satisfies(event -> {
            assertThat(event.getLevel()).isEqualTo(Level.ERROR);
            assertThat(event.getFormattedMessage())
                    .contains("GET /failing/{id}", "java.lang.IllegalStateException <- java.sql.SQLException",
                            "sqlState=22021", "FailingController.store:")
                    .doesNotContain(CANARY, "id-canary");
            assertThat(event.getThrowableProxy()).isNull();
        });
    }

    @Test
    void anExpectedErrorIsNotLogged() throws Exception {
        mockMvc.perform(get("/refused")).andExpect(status().isBadRequest());

        assertThat(appender.list).isEmpty();
    }

    @Test
    void aCircularCauseChainStillProducesASummary() {
        Exception outer = new Exception();
        outer.initCause(new Exception(outer));

        assertThat(UnexpectedErrorSummary.of(outer)).startsWith("java.lang.Exception <- java.lang.Exception");
    }

    @RestController
    static class FailingController {

        @GetMapping("/failing/{id}")
        void fail(@PathVariable String id) {
            try {
                store();
            } catch (SQLException exception) {
                throw new IllegalStateException(CANARY + id, exception);
            }
        }

        @GetMapping("/refused")
        void refuse() {
            throw new BadRequestException("refused");
        }

        private static void store() throws SQLException {
            throw new SQLException(CANARY, "22021");
        }
    }
}
