package com.iwrite.config;

import com.iwrite.scene.ai.WritingAssistant;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Availability only; scene authorization remains enforced by the analysis endpoint. */
@RestController
public class SceneAnalysisCapabilityController {
    private final WritingAssistant assistant;

    public SceneAnalysisCapabilityController(WritingAssistant assistant) {
        this.assistant = assistant;
    }

    @GetMapping("/api/capabilities/scene-analysis")
    public Availability availability() {
        return new Availability(assistant.available());
    }

    public record Availability(boolean sceneAnalysis) { }
}
