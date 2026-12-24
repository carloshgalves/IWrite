package com.iwrite.scene.ai;

import com.iwrite.llm.LlmTokenUsage;
import com.iwrite.llm.audit.LlmErrorCategory;
import com.iwrite.llm.gateway.LlmCallResult;
import com.iwrite.llm.gateway.LlmErrorClassifier;
import com.iwrite.scene.dto.SceneAnalysisResponse;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.ai.model.anthropic.autoconfigure.AnthropicChatAutoConfiguration;
import org.springframework.ai.model.chat.client.autoconfigure.ChatClientAutoConfiguration;
import org.springframework.ai.model.openai.autoconfigure.OpenAiChatAutoConfiguration;
import org.springframework.ai.model.tool.autoconfigure.ToolCallingAutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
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
            byte[] answer = (status == 200 ? success : "{\"error\":{\"message\":\"provider-body-canary\"}}")
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, answer.length);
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
            "anthropic,503,2,PROVIDER_UNAVAILABLE",
            "anthropic,400,1,PROVIDER_REQUEST_REJECTED",
            "anthropic,401,1,PROVIDER_REQUEST_REJECTED"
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
            assertThat(paths).hasSizeLessThanOrEqualTo(2);
        });
    }

    private void withAssistant(String provider, String timeout, Consumer<WritingAssistant> assertions) {
        String url = "http://127.0.0.1:" + server.getAddress().getPort();
        new ApplicationContextRunner()
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withConfiguration(AutoConfigurations.of(
                        ToolCallingAutoConfiguration.class,
                        ChatClientAutoConfiguration.class,
                        OpenAiChatAutoConfiguration.class,
                        AnthropicChatAutoConfiguration.class
                ))
                .withUserConfiguration(
                        OpenAiChatOptionsConfiguration.class,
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
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    assertions.accept(context.getBean(WritingAssistant.class));
                });
    }

    private static SceneAnalysisPrompt prompt() {
        return new SceneAnalysisPrompt("O quarto ficou silencioso.", null, false);
    }
}
