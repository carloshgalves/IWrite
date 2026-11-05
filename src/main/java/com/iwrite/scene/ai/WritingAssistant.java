package com.iwrite.scene.ai;

import com.iwrite.llm.gateway.LlmCallResult;
import com.iwrite.scene.dto.SceneAnalysisResponse;

public interface WritingAssistant {

    /** False unless an adapter explicitly supports analysis in this deployment. */
    default boolean available() { return false; }

    String provider();

    String model();

    LlmCallResult<SceneAnalysisResponse> analyzeScene(SceneAnalysisPrompt prompt);
}
