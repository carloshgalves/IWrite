# #254 — reavaliação Spring em 03/11/2026

## Atualização em 24/12/2026

A migração para Spring Boot 4.0.11 leva Framework 7.0.12 e Security 7.0.10, versões que já trazem a correção. As conclusões abaixo valem para a base registrada neste documento e ficam como histórico. O estado atual das exceções está em [supply-chain-security.md](../supply-chain-security.md).

Base: `master@0a905b609fcb2fadb91c8cd69adc38d43fd9621c`. Claim:
[#254, comentário 6604882273](https://github.com/carloshgalves/IWrite/issues/254#issuecomment-6604882273).
Status: **BLOCKED_FIX**. Esta entrega atualiza evidência e adiciona uma guarda de
regressão; não corrige as bibliotecas, não encerra #254 e não libera o beta #274.

## Dependências e disponibilidade do fix

`dependency:tree` resolve Boot **3.4.13**, Framework **6.2.15** (incluindo
`spring-webmvc` e `spring-webflux`), Security **6.4.13**, Tomcat **10.1.59** e
Spring AI **1.0.9**. WebFlux chega pelo modelo Spring AI; MCP WebMVC usa SDK
**0.18.3**. Presença no classpath não comprova exposição de endpoints WebFlux.

Os registros CNA VMware publicados no CVE List V5 informam intervalo afetado
6.2.0–6.2.19 para os três IDs. Acesso direto às páginas Spring abaixo recebeu
HTTP 403 do proxy nesta execução; o conteúdo primário foi lido pela publicação
CNA, sem contornar essa restrição:

| ID | Registro CNA | Condição descrita |
| --- | --- | --- |
| CVE-2026-47884 | [JSON](https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/2026/47xxx/CVE-2026-47884.json) | XsltView + mapping `/**` + view name implícito |
| CVE-2026-47890 | [JSON](https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/2026/47xxx/CVE-2026-47890.json) | SSE com fragmentos de view |
| CVE-2026-47892 | [JSON](https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/2026/47xxx/CVE-2026-47892.json) | endpoints funcionais WebFlux sob DispatcherServlet |

Fontes Spring: [47884](https://spring.io/security/cve-2026-47884/),
[47890](https://spring.io/security/cve-2026-47890/),
[47892](https://spring.io/security/cve-2026-47892/).
[GHSA-pc63-qcmh-9cmg](https://github.com/advisories/GHSA-pc63-qcmh-9cmg)
lista **7.0.9** como versão corrigida da 47884; o scan abaixo informa 7.0.9
para os três IDs.

O [metadata Central de Framework](https://repo.maven.apache.org/maven2/org/springframework/spring-core/maven-metadata.xml)
consultado termina a linha 6.2 em **6.2.19**. O último Boot 3.5.x publicado
consultado é **3.5.16**; seu [BOM](https://repo.maven.apache.org/maven2/org/springframework/boot/spring-boot-dependencies/3.5.16/spring-boot-dependencies-3.5.16.pom)
gerencia Framework **6.2.19**, Security **6.5.11** e Tomcat **10.1.55**.
Logo, esse upgrade isolado não corrige os três IDs e remover o override Tomcat
atual reduziria sua versão. Não se adotou Boot 4/Framework 7 sem um escopo de
migração e provas de compatibilidade. Uma futura linha OSS 6.2 corrigida deve
ser reavaliada quando efetivamente publicada, sem inventar versão ou backport.

## Superfícies de aplicação e guarda

A configuração real usa Spring MVC, controllers REST e MCP desabilitado por
padrão. Quando explicitamente habilitado em loopback, MCP **tem SSE e rotas
funcionais MVC** por autoconfiguração. O
[transporte SDK 0.18.3](https://github.com/modelcontextprotocol/java-sdk/blob/v0.18.3/mcp-spring/mcp-spring-webmvc/src/main/java/io/modelcontextprotocol/server/transport/WebMvcSseServerTransportProvider.java)
importa `org.springframework.web.servlet.function.RouterFunction`, usa
`ServerResponse.sse`, e envia `jsonMapper.writeValueAsString(message)` como
dados SSE. Não foi identificado uso de fragmentos de view nesse transporte.
Assim, a busca histórica por referências diretas em `src/main` era insuficiente
para afirmar ausência de SSE ou de toda rota funcional.

`SpringWebSurfaceIntegrationTest` inicia a aplicação real com MCP habilitado e
PostgreSQL fresco. Verifica ausência de beans XsltView, resolvers XsltViewResolver
(inclusive em composites), beans RouterFunction **WebFlux**, e tipos declarados
de retorno de controllers IWrite que renderizem views/fragmentos, incluindo
wrappers genéricos. Confirma também que as rotas funcionais **MVC** de MCP estão
presentes, evitando confundir as duas APIs. Três controles negativos introduzem
resolver XSLT aninhado, rota WebFlux e retorno de fragmentos encapsulado; cada
um provoca falha da guarda. Ciclo focal: **4 testes, 0 falhas/erros/skips**.

É uma guarda da superfície revisada, não reprodução de exploit nem prova
universal de não explorabilidade. Configurações customizadas, views construídas
dinamicamente, resolvers genéricos configurados manualmente para XSLT e tipos
de retorno apagados podem exigir revisão adicional. Qualquer introdução desses
recursos exige nova avaliação, mesmo com teste verde.

## Scan e SBOM reais, com limites explícitos

Foi gerado CycloneDX por `org.cyclonedx:cyclonedx-maven-plugin:2.9.1:makeBom`,
sem dependências de teste. Trivy **0.76.1**, obtido da release oficial e verificado
com o SHA-256 publicado, analisou esse SBOM com sua DB real obtida de
`ghcr.io/aquasecurity/trivy-db:2`. DB `UpdatedAt=2026-11-03T07:14:02.629452927Z`,
download `2026-11-03T13:22:07.465965661Z`. Não foi um scan da imagem final:
OS, JRE, frontend e conteúdo efetivo do container não estão cobertos.
Trivy alerta que SBOM de terceiro pode produzir detecção imprecisa.

Scan HIGH/CRITICAL completo, sem ignore: **24 ocorrências, 19 HIGH e 5 CRITICAL**;
os três IDs aparecem (47890 em ambos os módulos). Scan informativo retorna 0;
gate local CRITICAL sem ignore retorna **1**, como esperado. As demais ocorrências
continuam no JSON integral; não foram corrigidas nem receberam novas exceções.

| Evidência | SHA-256 |
| --- | --- |
| `backend-sbom.json` (361 KiB) | `5e3d271b72032a1176426c0b15594c189c7884f5736e5a84b3884809395604e7` |
| `backend-trivy.json` (188 KiB) | `45e5a7fe20bfa69a7d1a4a70c1b57a06eccacfff11a9a13ef4e6e5621f4abebb` |

Os arquivos completos e logs estão no recibo desta execução em
`/workspace/work/next-cycle-evidence/security254/`; devem acompanhar o handoff
como artifacts, sem transformar um resumo em alegação de scan de container.
Comandos reproduzíveis (usar os settings/JDK do ambiente quando necessário):

```bash
./mvnw dependency:tree -DoutputFile=dependency-before.txt
./mvnw org.cyclonedx:cyclonedx-maven-plugin:2.9.1:makeBom \
  -DoutputName=backend-sbom -DincludeTestScope=false
trivy sbom --scanners vuln --severity HIGH,CRITICAL --ignorefile /dev/null \
  --format json --output backend-trivy.json target/backend-sbom.json
trivy sbom --scanners vuln --severity CRITICAL --ignorefile /dev/null \
  --exit-code 1 target/backend-sbom.json
bash scripts/codex_cloud/verify.sh backend
```

O ciclo focal usou o mesmo provisionamento tmpfs/cleanup do verificador canônico,
limitando Maven a `-Dtest=SpringWebSurfaceIntegrationTest test`. A suíte backend
final deve ter recibo de HEAD, exit code e cleanup no handoff. Nenhum teste usa
API paga. Frontend completo e E2E de navegador não foram executados nesta fatia
de teste/documentação; CI/imagem final exigem evidência própria.

Nenhuma exceção, prazo (12/11 para estes três IDs), gate CRITICAL, workflow ou
dependência foi alterado. O responsável por #274 ainda precisa resolver a
correção/mitigação e a decisão de risco antes de manuscritos externos. Esta
reavaliação não estende automaticamente o prazo nem aceita o risco.
