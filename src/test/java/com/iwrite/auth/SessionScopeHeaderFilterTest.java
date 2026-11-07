package com.iwrite.auth;

import com.iwrite.tenant.entity.TenantMembershipRole;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SessionScopeHeaderFilterTest {
    @AfterEach
    void clearContext() { SecurityContextHolder.clearContext(); }

    @Test
    void bindsResponseToAuthenticatedUserAndTenant() throws Exception {
        UUID user = UUID.randomUUID();
        UUID tenant = UUID.randomUUID();
        var principal = new IWriteUserDetails(user, tenant, "synthetic@example.test", TenantMembershipRole.OWNER, "unused");
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.getAuthorities()));
        var response = new MockHttpServletResponse();
        new SessionScopeHeaderFilter().doFilter(new MockHttpServletRequest(), response, new MockFilterChain());
        assertThat(response.getHeader(SessionScopeHeaderFilter.HEADER)).isEqualTo(AuthSessionService.draftScope(user, tenant));
    }

    @Test
    void doesNotInventScopeForAnonymousRequests() throws Exception {
        var response = new MockHttpServletResponse();
        new SessionScopeHeaderFilter().doFilter(new MockHttpServletRequest(), response, new MockFilterChain());
        assertThat(response.getHeader(SessionScopeHeaderFilter.HEADER)).isNull();
    }
}
