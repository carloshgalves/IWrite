package com.iwrite.scene.ai;

import com.iwrite.llm.LlmTokenUsage;
import com.iwrite.llm.audit.LlmErrorCategory;
import com.iwrite.llm.gateway.LlmCallResult;
import com.iwrite.llm.gateway.LlmErrorClassifier;
import com.iwrite.scene.dto.SceneAnalysisResponse;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.ai.model.anthropic.autoconfigure.AnthropicChatAutoConfiguration;
import org.springframework.ai.model.chat.client.autoconfigure.ChatClientAutoConfiguration;
import org.springframework.ai.model.openai.autoconfigure.OpenAiChatAutoConfiguration;
import org.springframework.ai.model.tool.autoconfigure.ToolCallingAutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.convert.ApplicationConversionService;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

/**
 * What actually reaches a provider over HTTP with the project's own configuration: the path, the number
 * of calls one analysis can cost, and how each failure is classified for the audit. The SDKs own the
 * transport, so none of this is visible to a test that mocks the ChatClient.
 */
class ProviderHttpContractTest {

    private static final String ANALYSIS = "{\\\"summary\\\":\\\"s\\\",\\\"tone\\\":\\\"t\\\",\\\"pacing\\\":\\\"p\\\","
            + "\\\"strengths\\\":[],\\\"issues\\\":[],\\\"suggestions\\\":[]}";
    private static final String OPENAI_BODY = """
            {"id":"c","object":"chat.completion","created":0,"model":"effective-model",
             "choices":[{"index":0,"message":{"role":"assistant","content":"%s"},"finish_reason":"stop"}],
             "usage":{"prompt_tokens":100,"completion_tokens":50,"total_tokens":150}}
            """.formatted(ANALYSIS);
    private static final String ANTHROPIC_BODY = """
            {"id":"m","type":"message","role":"assistant","model":"effective-model",
             "content":[{"type":"text","text":"%s"}],"stop_reason":"end_turn","stop_sequence":null,
             "usage":{"input_tokens":100,"output_tokens":50}}
            """.formatted(ANALYSIS);

    private final List<String> paths = new CopyOnWriteArrayList<>();
    private final List<String> bodies = new CopyOnWriteArrayList<>();
    private ExecutorService threads;
    private HttpServer server;
    private volatile int status = 200;
    private volatile long delayMillis;
    private volatile String answerOverride;
    private volatile boolean stallAfterHeaders;

    @BeforeEach
    void startProvider() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        threads = Executors.newCachedThreadPool();
        server.setExecutor(threads);
        server.createContext("/", exchange -> {
            paths.add(exchange.getRequestURI().getPath());
            bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            try {
                Thread.sleep(delayMillis);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            }
            String success = exchange.getRequestURI().getPath().endsWith("/messages") ? ANTHROPIC_BODY : OPENAI_BODY;
            byte[] answer = (answerOverride != null ? answerOverride : status == 200 ? success : "{\"error\":{\"message\":\"provider-body-canary\"}}")
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, answer.length);
            if (stallAfterHeaders) {
                exchange.getResponseBody().write(answer, 0, 1);
                exchange.getResponseBody().flush();
                try {
                    Thread.sleep(3_000);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                }
                return;
            }
            exchange.getResponseBody().write(answer);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stopProvider() {
        server.stop(0);
        threads.shutdownNow();
    }

    @ParameterizedTest
    @CsvSource({"openai,/v1/chat/completions", "anthropic,/v1/messages"})
    void aSuccessfulAnalysisCostsOneCallToTheExpectedPath(String provider, String path) {
        withAssistant(provider, "60s", assistant -> {
            LlmCallResult<SceneAnalysisResponse> result = assistant.analyzeScene(prompt());

            assertThat(result.value().summary()).isEqualTo("s");
            assertThat(result.tokenUsage()).isEqualTo(new LlmTokenUsage(100, 50, 150));
            assertThat(result.model()).isEqualTo("effective-model");
            assertThat(paths).containsExactly(path);
        });
    }

    @ParameterizedTest
    @ValueSource(strings = "openai")
    void unconfiguredGenerationOptionsAreNotSent(String provider) {
        withAssistant(provider, "60s", assistant -> {
            assistant.analyzeScene(prompt());

            assertThat(bodies).singleElement().asString()
                    .contains("\"model\":\"gpt-4o-mini\"")
                    .doesNotContain("temperature", "max_tokens", "max_completion_tokens", "reasoning_effort");
        });
    }

    @ParameterizedTest
    @CsvSource({
            "openai,503,2,PROVIDER_UNAVAILABLE",
            "openai,400,1,PROVIDER_REQUEST_REJECTED",
            "openai,401,1,PROVIDER_REQUEST_REJECTED",
            "openai,429,2,PROVIDER_REQUEST_REJECTED",
            "anthropic,503,2,PROVIDER_UNAVAILABLE",
            "anthropic,400,1,PROVIDER_REQUEST_REJECTED",
            "anthropic,401,1,PROVIDER_REQUEST_REJECTED",
            "anthropic,429,2,PROVIDER_REQUEST_REJECTED"
    })
    void aFailureIsRetriedAtMostOnceAndClassified(String provider, int answer, int calls, LlmErrorCategory category) {
        status = answer;
        withAssistant(provider, "60s", assistant -> {
            Throwable failure = catchThrowable(() -> assistant.analyzeScene(prompt()));

            assertThat(new LlmErrorClassifier().classify(failure).category()).isEqualTo(category);
            assertThat(failure).hasMessageNotContaining("provider-body-canary");
            assertThat(paths).hasSize(calls);
        });
    }

    @ParameterizedTest
    @ValueSource(strings = {"openai", "anthropic"})
    void aProviderThatDoesNotAnswerInTimeIsATimeout(String provider) {
        delayMillis = 3_000;
        withAssistant(provider, "300ms", assistant -> {
            Throwable failure = catchThrowable(() -> assistant.analyzeScene(prompt()));

            assertThat(new LlmErrorClassifier().classify(failure).category()).isEqualTo(LlmErrorCategory.PROVIDER_TIMEOUT);
            assertThat(paths).hasSize(2);
        });
    }

    @Test
    void configuredGenerationOptionsReachAnOpenAiCompatibleProviderUnderItsOwnPath() {
        withAssistant("openai", "60s", assistant -> {
            assistant.analyzeScene(prompt());

            assertThat(paths).containsExactly("/openai/v1/chat/completions");
            assertThat(bodies).singleElement().asString().contains(
                    "\"model\":\"compatible-model\"", "\"temperature\":0.3",
                    "\"max_completion_tokens\":777", "\"reasoning_effort\":\"low\"");
        }, "OPENAI_API_PATH=/openai/v1", "OPENAI_MODEL=compatible-model", "OPENAI_TEMPERATURE=0.3",
                "OPENAI_MAX_COMPLETION_TOKENS=777", "OPENAI_REASONING_EFFORT=low");
    }

    @Test
    void anEmptyApiPathLeavesTheBaseUrlAsTheOnlyPrefix() {
        withAssistant("openai", "60s", assistant -> {
            assistant.analyzeScene(prompt());

            assertThat(paths).containsExactly("/chat/completions");
        }, "OPENAI_API_PATH=");
    }

    @Test
    void configuredGenerationOptionsReachAnthropic() {
        withAssistant("anthropic", "60s", assistant -> {
            assistant.analyzeScene(prompt());

            assertThat(bodies).singleElement().asString().contains(
                    "\"model\":\"claude-model\"", "\"temperature\":0.4", "\"max_tokens\":888");
        }, "ANTHROPIC_MODEL=claude-model", "ANTHROPIC_TEMPERATURE=0.4", "ANTHROPIC_MAX_TOKENS=888");
    }

    @ParameterizedTest
    @CsvSource({"openai,not-json-canary", "openai,{}", "anthropic,not-json-canary", "anthropic,{}"})
    void anUnreadableAnswerIsAnInvalidResponse(String provider, String answer) {
        answerOverride = answer;
        withAssistant(provider, "60s", assistant -> {
            Throwable failure = catchThrowable(() -> assistant.analyzeScene(prompt()));

            assertThat(new LlmErrorClassifier().classify(failure).category()).isEqualTo(LlmErrorCategory.INVALID_STRUCTURED_RESPONSE);
            assertThat(failure).hasMessageNotContaining("canary");
            assertThat(paths).hasSize(1);
        });
    }

    @ParameterizedTest
    @ValueSource(strings = {"openai", "anthropic"})
    void anAnswerThatStallsHalfwayIsATimeoutNotAnInvalidResponse(String provider) {
        stallAfterHeaders = true;
        withAssistant(provider, "500ms", assistant -> {
            Throwable failure = catchThrowable(() -> assistant.analyzeScene(prompt()));

            assertThat(new LlmErrorClassifier().classify(failure).category()).isEqualTo(LlmErrorCategory.PROVIDER_TIMEOUT);
        });
    }

    /** A listener whose accept queue is full never completes the handshake, like an unreachable host. */
    @ParameterizedTest
    @ValueSource(strings = {"openai", "anthropic"})
    void anUnreachableProviderFailsOnTheConnectTimeoutNotOnTheCallDeadline(String provider) throws Exception {
        List<Socket> queued = new ArrayList<>();
        try (ServerSocket unreachable = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            fillAcceptQueue(unreachable, queued);
            String url = "http://127.0.0.1:" + unreachable.getLocalPort();
            withAssistant(provider, "60s", assistant -> {
                long start = System.nanoTime();
                Throwable failure = catchThrowable(() -> assistant.analyzeScene(prompt()));

                assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(20));
                assertThat(new LlmErrorClassifier().classify(failure).category()).isEqualTo(LlmErrorCategory.PROVIDER_TIMEOUT);
            }, "OPENAI_CONNECT_TIMEOUT=300ms", "OPENAI_BASE_URL=" + url, "ANTHROPIC_BASE_URL=" + url);
        } finally {
            for (Socket socket : queued) {
                socket.close();
            }
        }
    }

    private static void fillAcceptQueue(ServerSocket listener, List<Socket> queued) throws IOException {
        for (int attempt = 0; attempt < 10; attempt++) {
            Socket socket = new Socket();
            queued.add(socket);
            try {
                socket.connect(listener.getLocalSocketAddress(), 300);
            } catch (SocketTimeoutException full) {
                return;
            }
        }
        throw new AssertionError("The accept queue never filled");
    }

    private void withAssistant(String provider, String timeout, Consumer<WritingAssistant> assertions, String... overrides) {
        String url = "http://127.0.0.1:" + server.getAddress().getPort();
        new ApplicationContextRunner()
                .withInitializer(new ConfigDataApplicationContextInitializer())
                // SpringApplication installs this one itself; it is what reads "5s" as a Duration.
                .withInitializer(context -> context.getBeanFactory()
                        .setConversionService(ApplicationConversionService.getSharedInstance()))
                .withConfiguration(AutoConfigurations.of(
                        ToolCallingAutoConfiguration.class,
                        ChatClientAutoConfiguration.class,
                        OpenAiChatAutoConfiguration.class,
                        AnthropicChatAutoConfiguration.class
                ))
                .withUserConfiguration(
                        OpenAiChatOptionsConfiguration.class,
                        ProviderConnectTimeoutConfiguration.class,
                        OpenAiWritingAssistant.class,
                        AnthropicWritingAssistant.class
                )
                .withPropertyValues(
                        "SPRING_AI_MODEL_CHAT=" + provider,
                        "OPENAI_BASE_URL=" + url,
                        "OPENAI_API_KEY=test-key",
                        "ANTHROPIC_BASE_URL=" + url,
                        "ANTHROPIC_API_KEY=test-key",
                        "OPENAI_READ_TIMEOUT=" + timeout
                )
                .withPropertyValues(overrides)
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    assertions.accept(context.getBean(WritingAssistant.class));
                });
    }

    private static SceneAnalysisPrompt prompt() {
        return new SceneAnalysisPrompt("O quarto ficou silencioso.", null, false);
    }
}
