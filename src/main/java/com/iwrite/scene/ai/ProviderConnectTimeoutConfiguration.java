package com.iwrite.scene.ai;

import org.springframework.ai.anthropic.http.okhttp.AnthropicHttpClientBuilderCustomizer;
import org.springframework.ai.openai.http.okhttp.OpenAiHttpClientBuilderCustomizer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;
import java.util.concurrent.TimeUnit;

/**
 * Gives up on an unreachable provider quickly. Spring AI 2 only exposes the deadline of the whole call,
 * so without this an analysis would hold its request for that long, twice, before failing. Set in an
 * interceptor because the SDKs apply their own per-request timeouts over the client's.
 */
@Configuration(proxyBeanMethods = false)
class ProviderConnectTimeoutConfiguration {

    @Bean
    OpenAiHttpClientBuilderCustomizer openAiConnectTimeout(@Value("${iwrite.ai.connect-timeout}") Duration timeout) {
        int millis = Math.toIntExact(timeout.toMillis());
        return builder -> builder.interceptor(chain ->
                chain.withConnectTimeout(millis, TimeUnit.MILLISECONDS).proceed(chain.request()));
    }

    @Bean
    AnthropicHttpClientBuilderCustomizer anthropicConnectTimeout(@Value("${iwrite.ai.connect-timeout}") Duration timeout) {
        int millis = Math.toIntExact(timeout.toMillis());
        return builder -> builder.interceptor(chain ->
                chain.withConnectTimeout(millis, TimeUnit.MILLISECONDS).proceed(chain.request()));
    }
}
