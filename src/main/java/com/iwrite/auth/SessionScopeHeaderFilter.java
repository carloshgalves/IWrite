package com.iwrite.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/** Binds a response to the server-resolved principal; the opaque value is not an access grant. */
final class SessionScopeHeaderFilter extends OncePerRequestFilter {
    static final String HEADER = "X-IWrite-Session-Scope";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.isAuthenticated()
                && authentication.getPrincipal() instanceof IWriteUserDetails principal) {
            response.setHeader(HEADER, AuthSessionService.draftScope(principal.userId(), principal.tenantId()));
        }
        chain.doFilter(request, response);
    }
}
