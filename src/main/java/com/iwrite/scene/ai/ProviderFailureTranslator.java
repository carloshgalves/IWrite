package com.iwrite.scene.ai;

import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.AnthropicRetryableException;
import com.anthropic.errors.AnthropicServiceException;
import com.openai.errors.OpenAIIoException;
import com.openai.errors.OpenAIRetryableException;
import com.openai.errors.OpenAIServiceException;
import org.springframework.ai.retry.NonTransientAiException;
import org.springframework.ai.retry.TransientAiException;

import java.util.function.Supplier;

/**
 * Keeps provider SDK exceptions inside the adapters.
 *
 * <p>Spring AI 2 calls the provider SDKs directly and lets their exceptions through, so without this
 * the gateway would audit every provider failure as an internal error. A 4xx answer is a rejected
 * request and anything else is an unavailable provider, the same split Spring AI 1 applied. The
 * translated message carries the status only: the SDK message can quote the provider's response body.
 */
final class ProviderFailureTranslator {

    private ProviderFailureTranslator() {
    }

    static <T> T translating(Supplier<T> providerCall) {
        try {
            return providerCall.get();
        } catch (OpenAIServiceException failure) {
            throw forStatus(failure.statusCode(), failure);
        } catch (AnthropicServiceException failure) {
            throw forStatus(failure.statusCode(), failure);
        } catch (OpenAIIoException | OpenAIRetryableException
                 | AnthropicIoException | AnthropicRetryableException failure) {
            throw new TransientAiException("AI provider unreachable", failure);
        }
    }

    private static RuntimeException forStatus(int status, RuntimeException failure) {
        String message = "AI provider answered HTTP " + status;
        return status >= 400 && status < 500
                ? new NonTransientAiException(message, failure)
                : new TransientAiException(message, failure);
    }
}
