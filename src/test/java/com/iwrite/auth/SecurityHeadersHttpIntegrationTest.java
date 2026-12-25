package com.iwrite.auth;

import com.iwrite.book.entity.Book;
import com.iwrite.chapter.entity.Chapter;
import com.iwrite.scene.entity.Scene;
import com.iwrite.section.entity.BookSection;
import com.iwrite.support.TestDatabaseInitializer;
import com.iwrite.tenant.entity.Tenant;
import com.iwrite.tenant.entity.TenantMembership;
import com.iwrite.tenant.entity.TenantMembershipRole;
import com.iwrite.user.entity.User;
import com.iwrite.user.entity.UserCredential;
import jakarta.persistence.EntityManager;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SecurityHeadersHttpIntegrationTest {
    private static final String PASSWORD = "synthetic-password-A1";
    @LocalServerPort int port;
    @Autowired EntityManager em;
    @Autowired PlatformTransactionManager tx;
    @Autowired PasswordEncoder encoder;
    @DynamicPropertySource static void db(DynamicPropertyRegistry r) {
        TestDatabaseInitializer.prepareDatabase();
        r.add("spring.datasource.url", TestDatabaseInitializer::testDbUrl);
        r.add("spring.datasource.username", TestDatabaseInitializer::username);
        r.add("spring.datasource.password", TestDatabaseInitializer::password);
        r.add("iwrite.current-user.development.enabled", () -> "false");
    }
    record Fixture(UUID book, UUID scene, String email) {}
    Fixture fixture() {
        return new TransactionTemplate(tx).execute(s -> {
            Tenant tenant = new Tenant(); tenant.setName("synthetic workspace"); tenant.setDefaultTimeZoneId("America/Sao_Paulo"); em.persist(tenant);
            User user = new User(); user.setDisplayName("Synthetic author"); String email = UUID.randomUUID()+"@iwrite.local"; user.setEmail(email); user.setTimeZoneId("America/Sao_Paulo"); em.persist(user);
            UserCredential credential = new UserCredential(); credential.setUserId(user.getId()); credential.setPasswordHash(encoder.encode(PASSWORD)); em.persist(credential);
            TenantMembership membership = new TenantMembership(); membership.setTenant(tenant); membership.setUser(user); membership.setRole(TenantMembershipRole.OWNER); em.persist(membership);
            Book book = new Book(); book.setTenant(tenant); book.setOwner(user); book.setTitle("Synthetic book"); em.persist(book);
            BookSection section = new BookSection(); section.setBook(book); section.setTitle("Synthetic part"); section.setSortOrder(0); em.persist(section);
            Chapter chapter = new Chapter(); chapter.setBook(book); chapter.setSection(section); chapter.setTitle("Synthetic chapter"); chapter.setSortOrder(0); em.persist(chapter);
            Scene scene = new Scene(); scene.setBook(book); scene.setChapter(chapter); scene.setTitle("Synthetic scene"); scene.setSortOrder(0); scene.setContentText("synthetic manuscript canary"); em.persist(scene); em.flush();
            return new Fixture(book.getId(),scene.getId(),email);
        });
    }
    HttpResponse<byte[]> send(HttpClient c, String method, String path, String body, String csrf) throws Exception {
        var b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
        if (csrf != null) b.header("X-XSRF-TOKEN",csrf);
        if (body == null) b.method(method,HttpRequest.BodyPublishers.noBody());
        else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
        return c.send(b.build(),HttpResponse.BodyHandlers.ofByteArray());
    }
    void noStore(HttpResponse<?> r) {
        List<String> values = r.headers().allValues("Cache-Control");
        assertThat(values).isNotEmpty();
        String combined = String.join(",", values).toLowerCase(java.util.Locale.ROOT);
        assertThat(combined).contains("no-store").doesNotContain("public", "s-maxage");
        assertThat(r.headers().allValues("X-Content-Type-Options")).containsExactly("nosniff");
    }
    @Test void actualRoutesKeepSecurityHeadersAndPrivateContentIsolated() throws Exception {
        Fixture f=fixture(); var cookies=new CookieManager(); var client=HttpClient.newBuilder().cookieHandler(cookies).followRedirects(HttpClient.Redirect.NEVER).build();
        var unauth=send(client,"GET","/api/scenes/"+f.scene(),null,null); assertThat(unauth.statusCode()).isEqualTo(401); noStore(unauth);
        var csrf=send(client,"GET","/api/auth/csrf",null,null); assertThat(csrf.statusCode()).isEqualTo(204); noStore(csrf);
        var token=cookies.getCookieStore().getCookies().stream().filter(c -> c.getName().equals("XSRF-TOKEN")).findFirst().orElseThrow().getValue();
        var denied=send(client,"POST","/api/auth/login","{}",null); assertThat(denied.statusCode()).isEqualTo(401); noStore(denied);
        var login=send(client,"POST","/api/auth/login","{\"email\":\""+f.email()+"\",\"password\":\""+PASSWORD+"\"}",token); assertThat(login.statusCode()).isEqualTo(200); noStore(login);
        assertThat(login.headers().allValues("Set-Cookie").stream().filter(v -> v.startsWith("JSESSIONID=")).toList()).singleElement().asString().containsIgnoringCase("HttpOnly");
        assertThat(cookies.getCookieStore().getCookies().stream().anyMatch(c -> c.getName().equals("JSESSIONID"))).isTrue();
        var forbidden=send(client,"POST","/api/auth/logout",null,null); assertThat(forbidden.statusCode()).isEqualTo(403); noStore(forbidden);
        for(String path:List.of("/api/scenes/"+f.scene(),"/api/scenes/"+f.scene()+"/offline")) { var response=send(client,"GET",path,null,null); assertThat(response.statusCode()).isEqualTo(200); noStore(response); assertThat(new String(response.body(),StandardCharsets.UTF_8)).contains("synthetic manuscript canary"); }
        for(String format:List.of("md","docx")) { var response=send(client,"GET","/api/books/"+f.book()+"/exports/manuscript?format="+format,null,null); assertThat(response.statusCode()).isEqualTo(200); noStore(response); assertThat(response.headers().firstValue("Content-Disposition")).hasValueSatisfying(v -> assertThat(v).contains("attachment")); assertThat(response.headers().firstValueAsLong("Content-Length")).hasValue(response.body().length); assertThat(response.body()).isNotEmpty(); }
        var missing=send(client,"GET","/api/scenes/"+UUID.randomUUID(),null,null); assertThat(missing.statusCode()).isEqualTo(404); noStore(missing);
        Fixture outsider = fixture();
        var otherCookies = new CookieManager();
        var otherClient = HttpClient.newBuilder().cookieHandler(otherCookies).build();
        send(otherClient,"GET","/api/auth/csrf",null,null);
        String otherToken = otherCookies.getCookieStore().getCookies().stream().filter(c -> c.getName().equals("XSRF-TOKEN")).findFirst().orElseThrow().getValue();
        var otherLogin = send(otherClient,"POST","/api/auth/login","{\"email\":\""+outsider.email()+"\",\"password\":\""+PASSWORD+"\"}",otherToken);
        assertThat(otherLogin.statusCode()).isEqualTo(200);
        for (String path : List.of("/api/scenes/"+f.scene(), "/api/books/"+f.book()+"/exports/manuscript")) {
            var crossTenant = send(otherClient,"GET",path,null,null);
            assertThat(crossTenant.statusCode()).isEqualTo(404); noStore(crossTenant);
            assertThat(new String(crossTenant.body(),StandardCharsets.UTF_8)).doesNotContain("synthetic manuscript canary");
        }
        var other=HttpClient.newHttpClient(); var protectedExport=send(other,"GET","/api/books/"+f.book()+"/exports/manuscript",null,null); assertThat(protectedExport.statusCode()).isEqualTo(401); noStore(protectedExport); assertThat(new String(protectedExport.body(),StandardCharsets.UTF_8)).doesNotContain("synthetic manuscript canary");
    }

    /** Session fixation: a login over an existing session must not keep the id the client arrived with. */
    @Test void loginOverAnExistingSessionRotatesItsIdAndRetiresTheOldOne() throws Exception {
        Fixture f = fixture();
        var cookies = new CookieManager();
        var client = HttpClient.newBuilder().cookieHandler(cookies).build();
        String credentials = "{\"email\":\"" + f.email() + "\",\"password\":\"" + PASSWORD + "\"}";
        send(client, "GET", "/api/auth/csrf", null, null);
        assertThat(send(client, "POST", "/api/auth/login", credentials, cookie(cookies, "XSRF-TOKEN")).statusCode()).isEqualTo(200);
        String firstId = cookie(cookies, "JSESSIONID");
        send(client, "GET", "/api/auth/csrf", null, null);
        assertThat(send(client, "POST", "/api/auth/login", credentials, cookie(cookies, "XSRF-TOKEN")).statusCode()).isEqualTo(200);

        assertThat(cookie(cookies, "JSESSIONID")).isNotEqualTo(firstId);
        assertThat(send(client, "GET", "/api/auth/me", null, null).statusCode()).isEqualTo(200);
        var withRetiredId = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/auth/me"))
                .header("Cookie", "JSESSIONID=" + firstId).build();
        assertThat(HttpClient.newHttpClient().send(withRetiredId, HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(401);
    }

    private static String cookie(CookieManager cookies, String name) {
        return cookies.getCookieStore().getCookies().stream().filter(c -> c.getName().equals(name)).findFirst().orElseThrow().getValue();
    }
}
