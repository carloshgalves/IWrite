package com.iwrite.mcp;

import com.iwrite.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.core.ResolvableType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.View;
import org.springframework.web.servlet.ViewResolver;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.servlet.view.ContentNegotiatingViewResolver;
import org.springframework.web.servlet.view.ViewResolverComposite;
import org.springframework.web.servlet.view.xslt.XsltView;
import org.springframework.web.servlet.view.xslt.XsltViewResolver;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Reassessment tripwire for #254, including auto-configured MCP beans. This records the reviewed
 * surface, not a claim that the affected Framework libraries are fixed or universally unexploitable.
 */
@TestPropertySource(properties = {
        "spring.ai.mcp.server.enabled=true",
        "server.address=127.0.0.1"
})
class SpringWebSurfaceIntegrationTest extends PostgresIntegrationTest {

    @Autowired
    private ApplicationContext context;

    @Autowired
    private RequestMappingHandlerMapping mappings;

    @Test
    void reviewedApplicationHasNoXsltReactiveRoutesOrControllerViewRendering() {
        assertNoXsltOrReactiveRoutes(context);
        var applicationHandlers = mappings.getHandlerMethods().values().stream()
                .filter(handler -> handler.getBeanType().getPackageName().startsWith("com.iwrite."))
                .toList();
        assertThat(applicationHandlers).as("inspect real application mappings").isNotEmpty();
        applicationHandlers.forEach(SpringWebSurfaceIntegrationTest::assertNoViewReturnType);

        // MCP really DOES contribute functional MVC routes. They must not be confused with the
        // WebFlux RouterFunction type named by CVE-2026-47892, nor SSE JSON-RPC with view fragments.
        assertThat(context.getBeansOfType(org.springframework.web.servlet.function.RouterFunction.class))
                .as("enabled MCP contributes servlet functional routes")
                .isNotEmpty();
    }

    @Test
    void tripwireRejectsXsltResolverIncludingNestedResolver() {
        try (var fixture = new GenericApplicationContext()) {
            var composite = new ViewResolverComposite();
            composite.setViewResolvers(List.of(new XsltViewResolver()));
            fixture.registerBean("views", ViewResolver.class, () -> composite);
            fixture.refresh();
            assertThatThrownBy(() -> assertNoXsltOrReactiveRoutes(fixture))
                    .isInstanceOf(AssertionError.class).hasMessageContaining("XSLT");
        }
    }

    @Test
    void tripwireRejectsFunctionalWebFluxRoute() {
        try (var fixture = new GenericApplicationContext()) {
            fixture.registerBean("reactiveRoutes", org.springframework.web.reactive.function.server.RouterFunction.class,
                    () -> org.springframework.web.reactive.function.server.RouterFunctions.route()
                            .GET("/negative-control", request ->
                                    org.springframework.web.reactive.function.server.ServerResponse.ok().build())
                            .build());
            fixture.refresh();
            assertThatThrownBy(() -> assertNoXsltOrReactiveRoutes(fixture))
                    .isInstanceOf(AssertionError.class).hasMessageContaining("WebFlux");
        }
    }

    @Test
    void tripwireRejectsWrappedViewFragments() throws Exception {
        var handler = new HandlerMethod(new ViewFragmentFixture(),
                ViewFragmentFixture.class.getDeclaredMethod("fragments"));
        assertThatThrownBy(() -> assertNoViewReturnType(handler))
                .isInstanceOf(AssertionError.class).hasMessageContaining("view rendering");
    }

    private static void assertNoXsltOrReactiveRoutes(ApplicationContext application) {
        assertThat(application.getBeansOfType(XsltView.class)).as("XSLT views require reassessment").isEmpty();
        application.getBeansOfType(ViewResolver.class).values()
                .forEach(SpringWebSurfaceIntegrationTest::assertNoXsltResolver);
        assertThat(application.getBeansOfType(org.springframework.web.reactive.function.server.RouterFunction.class))
                .as("WebFlux functional routes require reassessment").isEmpty();
    }

    private static void assertNoXsltResolver(ViewResolver resolver) {
        assertThat(resolver).as("XSLT resolver requires reassessment").isNotInstanceOf(XsltViewResolver.class);
        if (resolver instanceof ViewResolverComposite composite) {
            composite.getViewResolvers().forEach(SpringWebSurfaceIntegrationTest::assertNoXsltResolver);
        } else if (resolver instanceof ContentNegotiatingViewResolver negotiating
                && negotiating.getViewResolvers() != null) {
            negotiating.getViewResolvers().forEach(SpringWebSurfaceIntegrationTest::assertNoXsltResolver);
        }
    }

    private static void assertNoViewReturnType(HandlerMethod handler) {
        assertNoViewType(ResolvableType.forMethodReturnType(handler.getMethod()), handler.toString());
    }

    private static void assertNoViewType(ResolvableType type, String handler) {
        Class<?> resolved = type.resolve();
        if (resolved == null) return;
        assertThat(View.class.isAssignableFrom(resolved) || ModelAndView.class.isAssignableFrom(resolved)
                || org.springframework.web.servlet.view.FragmentsRendering.class.isAssignableFrom(resolved)
                || org.springframework.web.reactive.result.view.Rendering.class.isAssignableFrom(resolved))
                .as("controller view rendering requires reassessment: %s", handler).isFalse();
        for (ResolvableType generic : type.getGenerics()) {
            assertNoViewType(generic, handler);
        }
    }

    private static class ViewFragmentFixture {
        public org.springframework.http.ResponseEntity<org.springframework.web.servlet.view.FragmentsRendering> fragments() {
            return null;
        }
    }
}
