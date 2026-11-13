package com.iwrite.config;

import com.iwrite.scene.ai.DisabledWritingAssistant;
import com.iwrite.scene.ai.WritingAssistant;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SceneAnalysisCapabilityControllerTest {
    @Test void reportsDisabledAssistant() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new SceneAnalysisCapabilityController(new DisabledWritingAssistant())).build();
        mvc.perform(get("/api/capabilities/scene-analysis")).andExpect(status().isOk())
                .andExpect(jsonPath("$.sceneAnalysis").value(false));
    }

    @Test void reportsConfiguredProvider() throws Exception {
        var assistant = mock(WritingAssistant.class);
        when(assistant.available()).thenReturn(true);
        var mvc = MockMvcBuilders.standaloneSetup(new SceneAnalysisCapabilityController(assistant)).build();
        mvc.perform(get("/api/capabilities/scene-analysis")).andExpect(status().isOk())
                .andExpect(jsonPath("$.sceneAnalysis").value(true));
    }
}
