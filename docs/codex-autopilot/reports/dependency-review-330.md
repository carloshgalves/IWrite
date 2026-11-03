# Dependency review independente — PR #330

**PASS_DELTA** no intervalo `0a905b609fcb2fadb91c8cd69adc38d43fd9621c` → `e1c132558dc5dbebb37a632732c9ffed189b842d`. Não há dependências, versões, licenças, origens, ferramentas ou CVEs novas introduzidas pela PR. Isto é um parecer técnico comparativo; **não substitui nem torna verde o check obrigatório Dependency Review**.

O check nativo permanece **UNAVAILABLE_ENTITLEMENT**: recebeu runner e executou, mas a feature não está disponível sem Dependency graph/GHAS, conforme diagnóstico fornecido pelo revisor principal. Não é `CI_NOT_RUN` nem evidência de billing. O endpoint graph compare também não é suportado pelo conector (`INVALID_ARGUMENT`). Nenhum status/check foi criado ou alterado nesta revisão.

## Comparação resolvida e escopo

- Diff completo: somente `docs/supply-chain-security.md`, `docs/validation/254-spring-security-reassessment.md` e `src/test/java/com/iwrite/mcp/SpringWebSurfaceIntegrationTest.java`. O teste usa Spring/JUnit/AssertJ já existentes, sem novos executores ou downloads.
- **120** arquivos de inputs de supply chain (manifestos, lockfiles, wrapper, Docker/Compose, workflows, scripts e configuração de agentes) têm conteúdo idêntico. Os dois worktrees detached permanecem limpos; `git diff --check`: **exit 0**.
- CycloneDX 2.9.1 gerado de novo separadamente nos dois SHAs, com mesmo Temurin **21.0.9**, Maven **3.10.0**, settings e perfil padrão, sem testes: **141** componentes de produção, **13** diretos, **128** transitivos, **321** arestas. Zero adições/remoções ou alterações de componentes, PURLs, versões, hashes, licenças, referências/origens e arestas. Comparação canônica ignora apenas UUID/timestamp da geração do SBOM.
- Árvore Maven mediada incluindo teste: **173** dependências únicas + raiz, **15** diretas, **173** arestas; idêntica. SBOM e árvore: **exit 0** em ambos SHAs.
- **141/141** SHA-256 do SBOM conferem com os JARs resolvidos no cache local; zero ausentes/divergentes. Todos os 141 têm o mesmo ID de origem Maven Central no cache. As **447** referências POM de fonte/site/VCS são idênticas. Isto não autentica independentemente mantenedores, assinaturas, código-fonte ou downloads novos.
- Lock npm inalterado: **694** entradas de pacote; **610** URLs declaradas, todas `registry.npmjs.org`; **84** entradas já não declaram `resolved`/`integrity`. Não houve instalação/audit/scan npm nesta revisão. A lacuna é pré-existente e não introduzida pela PR.
- **17** referências de Actions fixadas em SHA completo; **12** referências de imagens externas Docker/Compose/CI fixadas em digest. OpenTelemetry Agent retém URL de versão fixa e SHA-256 `ADD --checksum`. Configuração idêntica; sem build/scan da imagem final.

## Vulnerabilidades: delta aprovado, baseline continua aberto

Trivy **0.76.1** executado **de novo nos dois SBOMs** com a mesma DB real em cache (`UpdatedAt=2026-11-03T07:14:02.629452927Z`), sem atualizar DB nem aplicar ignore. Ambos scans informativos: **exit 0**. O multiconjunto completo é idêntico: **70 ocorrências = 10 LOW + 36 MEDIUM + 19 HIGH + 5 CRITICAL**; zero adicionadas/removidas. Exit 0 é informativo, não um gate CRITICAL aprovado.

**OPEN / baseline CRITICAL e HIGH:** Framework **6.2.15** continua afetado. `CVE-2026-47884`, `CVE-2026-47890` e `CVE-2026-47892` continuam presentes (47890 em webmvc e webflux). **#254 permanece OPEN**; este parecer não corrige CVEs, não aceita risco, não remove/estende exceções e não autoriza merge/beta/release. O scan cobre somente dependências Maven de produção do SBOM de terceiro; não cobre container, OS, JRE ou frontend.

## Licenças e limites

Maven: **0** componentes sem declaração de licença; **3** contêm declaração por nome sem ID SPDX: `ch.qos.logback:logback-classic:1.5.22` e `logback-core:1.5.22` (`GNU Lesser General Public License`), `org.antlr:antlr-runtime:3.5.3` (`BSD licence`). npm: **0** entradas de pacote sem licença declarada. Todos estes metadados permanecem iguais à base. As declarações são metadados POM/lock, não uma validação jurídica. Não foi encontrada política de allow/deny de licenças na política supply chain do repo; nenhuma aprovação jurídica ou compatibilidade foi inventada. Inventário completo e contagens estão em `report.json` e `component-inventory.json`.

## Achados por eixo

- **Spec:** zero achados novos de dependências; revisão limitada ao delta da PR e à política vigente de supply chain.
- **Engineering:** zero achados novos de supply chain; ferramentas, scripts, workflows, inputs e árvore resolvida incluindo testes permanecem iguais.
- **IWrite invariants:** zero achados novos de dependências; não há código de produção, persistência, autorização ou configuração operacional alterados. Revisão semântica/exploit geral não integra este parecer.

Baseline vulnerável **OPEN** e lacunas preexistentes de metadados não são escondidos pelo `PASS_DELTA`.

## Proveniência e comandos

Os arquivos antigos de autoria de #254 tiveram hashes conferidos com `receipt.json` e com o manifesto da branch de relatório da PR #329: SBOM **369605 bytes**, SHA-256 `5e3d271b72032a1176426c0b15594c189c7884f5736e5a84b3884809395604e7`; scan completo **338058 bytes**, SHA-256 `b80c655d520eabe76c6d4c8ecbbb9bdae89d15912be0483918358e2d5f88aeaf`. Manifesto referencia exatamente os SHAs base/HEAD desta revisão. Componentes/arestas do SBOM antigo também conferem com o HEAD fresco. Esses arquivos antigos não são atribuídos ao revisor; os novos scans desta revisão são `base-trivy.json` e `head-trivy.json`. O manifesto #329 foi lido do checkout local fornecido, sem novo fetch GitHub.

Para cada contexto `base` e `head`, o script `run-maven.sh` executou no worktree correspondente:

```bash
source /workspace/iwrite-cloud/java-env.sh
export PATH="$JAVA_HOME/bin:$PATH"
./mvnw -s /workspace/iwrite-cloud/settings.xml -B org.cyclonedx:cyclonedx-maven-plugin:2.9.1:makeBom -DoutputDirectory=/workspace/work/dependency330-evidence -DoutputName=CONTEXT-sbom -DincludeTestScope=false
./mvnw -s /workspace/iwrite-cloud/settings.xml -B org.apache.maven.plugins:maven-dependency-plugin:3.8.1:tree -DoutputType=json -DoutputFile=/workspace/work/dependency330-evidence/CONTEXT-tree.json
/tmp/security254-trivy/trivy sbom --quiet --cache-dir /tmp/security254-trivy/cache --skip-db-update --scanners vuln --severity UNKNOWN,LOW,MEDIUM,HIGH,CRITICAL --ignorefile /dev/null --format json --output /workspace/work/dependency330-evidence/CONTEXT-trivy.json /workspace/work/dependency330-evidence/CONTEXT-sbom.json
```

Cada um dos seis comandos teve **exit 0**. Maven mostrou avisos de descoberta de prefixos em repositórios transitivos HTTP 403, mas resolveu os componentes e validou ambos SBOMs com `BUILD SUCCESS`; não se contornou a política de rede. Não foram executados testes, DB, containers ou APIs pagas nesta revisão. Nenhuma feature foi editada, publicada, commitada ou enviada.

Início: `2026-11-03T13:51:59Z`; fim: `2026-11-03T13:55:10.820420+00:00`. Modelo solicitado **gpt-6.1-sol / high**; modelo/esforço efetivos e usage **null**, sem recibo de roteamento. `review_guard_allow=true` informado pelo principal, sem alegar um recibo independente. Evidência JSON, logs, inventários e hashes: diretório `/workspace/work/dependency330-evidence/`, manifesto `SHA256SUMS`.
