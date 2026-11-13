# Relatório de dependências — ciclo Dependabot de 13/11/2026

**Repositório:** `carloshgalves/IWrite`  
**Branch de destino:** `master`  
**Baseline antes do ciclo:** `340d2dd6575899e126988494e3c15bbf95bc14eb` (merge da PR #373)  
**Estado após as sete integrações:** `9a9a630c107bcdb357f277350e5bfcddbd7b497c`  
**Escopo:** 8 PRs abertas do autor `dependabot[bot]`; 7 mescladas, 1 fechada sem merge.  
**Método:** revisão de diff/lockfile, verificação de metadados de PR, resultados históricos de workflows e comparação das versões resolvidas. **Não houve nova execução local da suíte sobre o master consolidado.**

## 1. Resultado e impacto no inventário

- **Novos pacotes npm:** 0.
- **Pacotes npm removidos:** 0.
- **Pacotes com versão resolvida alterada:** 19, incluindo dependências transitivas e variantes de binários por plataforma.
- **Total de entradas em `web/package-lock.json`:** 695 antes e 695 depois.
- **Outras atualizações:** plugin Maven JaCoCo, ação GitHub `actions/setup-java`, duas referências de imagem `node:24-alpine` por digest (em dois Dockerfiles), Python Alpine do stub e Grafana OTel LGTM.
- **React / ReactDOM:** continuaram em `19.2.9`; o título do grupo `next-react` não significa upgrade do React.
- **TipTap:** continuou em `3.32.0`; a proposta de atualização foi encerrada sem merge.
- **Não foram introduzidas novas funcionalidades de produto ou APIs deliberadamente**, mas houve novas versões de bibliotecas, ferramentas e imagens; o efeito efetivo exige verificação.

## 2. Decisão por PR, em ordem de integração

| Ordem | PR | Dependência ou conjunto | Decisão | Commit de integração | Evidência e observação |
| --- | --- | --- | --- | --- | --- |
| 1 | [#369](https://github.com/carloshgalves/IWrite/pull/369) | Next.js, eslint-config-next e transitivas | **Merge** | `58ca5bc` | CI e scan de container históricos aprovados; release de manutenção com correções de segurança |
| 2 | [#368](https://github.com/carloshgalves/IWrite/pull/368) | actions/setup-java | **Merge** | `8933484` | CI histórico aprovado; ação fixada em SHA |
| 3 | [#326](https://github.com/carloshgalves/IWrite/pull/326) | JaCoCo Maven plugin | **Merge** | `cace36a` | CI e container scan históricos aprovados |
| 4 | [#324](https://github.com/carloshgalves/IWrite/pull/324) | Python stub e Grafana OTel LGTM | **Merge** | `5e95275` | CI histórico aprovado; operação de observabilidade ainda requer smoke |
| 5 | [#323](https://github.com/carloshgalves/IWrite/pull/323) | node:24-alpine em `web/Dockerfile` | **Merge** | `cdced09` | CI e container scan históricos aprovados |
| 6 | [#325](https://github.com/carloshgalves/IWrite/pull/325) | node:24-alpine em `Dockerfile` | **Merge** | `4f87cbd` | CI e container scan históricos aprovados |
| 7 | [#370](https://github.com/carloshgalves/IWrite/pull/370) | TanStack, Playwright, Autoprefixer, PostCSS | **Merge** | `9a9a630` | CI e container scan históricos aprovados |
| — | [#327](https://github.com/carloshgalves/IWrite/pull/327) | TipTap 3.32.0 → 3.33.0 | **Fechada, não mesclada** | — | CI frontend falhou em runner real no teste do dashboard; causa não atribuída ao TipTap. Reabrir atualização a partir do master e validar com #355 |

**Branch alvo e retarget:** todas as oito PRs já tinham `master` como base, que permaneceu a branch correta. Os merges foram efetuados sequencialmente contra o `master` atualizado a cada operação, com conferência do HEAD esperado da PR. Não foi necessário retarget para uma branch de integração intermediária. Uma PR fechada não foi incorporada. Não houve merge da PR #327 para forçar aceitação dos testes.

**Limite do CI:** os workflows listados acima executaram e passaram em seus HEADs históricos, antes da integração conjunta. O `Dependency Review` não foi contabilizado como PASS: sua falha recorrente está associada à indisponibilidade da funcionalidade na configuração do repositório. **Não existe aqui evidência de que o master combinado passou por CI, scan atualizado ou E2E.** Falhas com `runner_id=0` e zero steps em outras execuções representam `CI_NOT_RUN`, não testes reprovados nem aprovados.

## 3. Alterações diretas — npm

| Pacote | Antes → Depois | Escopo | O que oferece ao iWrite / impacto |
| --- | --- | --- | --- |
| `next` | 15.5.28 → **15.5.29** | Execução | Framework web, roteamento, renderização e build do frontend. Release 15.5.29 inclui correções oficiais para resposta encaminhada, otimização de imagens SVG e exposição de cabeçalho interno de cookie HttpOnly; não presumir que cada vetor exista na aplicação |
| `eslint-config-next` | 15.5.28 → **15.5.29** | Desenvolvimento | Regras e integração de lint do ecossistema Next. Mantido alinhado à versão do framework |
| `@tanstack/react-query` | 5.104.5 → **5.106.1** | Execução | Cache de consultas, carregamento assíncrono, invalidação após escrita e atualização da interface. É sensível aos fluxos de cenas e autosave |
| `@playwright/test` | 1.64.1 → **1.65.0** | Testes | Runner, assertions e execução de testes ponta a ponta no navegador; não compõe a experiência de escrita em produção |
| `autoprefixer` | 10.6.1 → **10.6.2** | Build/CSS | Adiciona prefixos CSS conforme compatibilidade de navegadores; impacto na geração dos estilos |
| `postcss` | 8.5.31 → **8.5.32** | Build/CSS | Processa CSS, integra transformações da cadeia Tailwind/Autoprefixer. Verificar também cópias transitivas que eventualmente sejam resolvidas em outra versão |

## 4. Alterações transitivas — npm (todas as 13 restantes)

Cada linha abaixo representa uma entrada distinta de `node_modules/` cujo campo `version` mudou no lockfile; nenhuma foi classificada como pacote novo ou removido.

| Pacote resolvido | Antes → Depois | Papel |
| --- | --- | --- |
| `@next/env` | 15.5.28 → 15.5.29 | Carregamento/gestão de variáveis de ambiente para Next.js |
| `@next/eslint-plugin-next` | 15.5.28 → 15.5.29 | Regras ESLint específicas do Next, transitiva de `eslint-config-next` |
| `@next/swc-darwin-arm64` | 15.5.28 → 15.5.29 | Compilador SWC para macOS Apple Silicon |
| `@next/swc-darwin-x64` | 15.5.28 → 15.5.29 | Compilador SWC para macOS x64 |
| `@next/swc-linux-arm64-gnu` | 15.5.28 → 15.5.29 | Compilador SWC para Linux ARM64 glibc |
| `@next/swc-linux-arm64-musl` | 15.5.28 → 15.5.29 | Compilador SWC para Linux ARM64 musl/Alpine |
| `@next/swc-linux-x64-gnu` | 15.5.28 → 15.5.29 | Compilador SWC para Linux x64 glibc |
| `@next/swc-linux-x64-musl` | 15.5.28 → 15.5.29 | Compilador SWC para Linux x64 musl/Alpine |
| `@next/swc-win32-arm64-msvc` | 15.5.28 → 15.5.29 | Compilador SWC para Windows ARM64 |
| `@next/swc-win32-x64-msvc` | 15.5.28 → 15.5.29 | Compilador SWC para Windows x64 |
| `@tanstack/query-core` | 5.104.5 → 5.106.1 | Motor de cache e ciclo de vida de consultas usado pelo React Query |
| `playwright` | 1.64.1 → 1.65.0 | Automação de navegador utilizada pelo pacote de testes |
| `playwright-core` | 1.64.1 → 1.65.0 | Núcleo de automação e comunicação com browsers do Playwright |

**Observação sobre SWC:** as oito variantes são opcionais e específicas de plataforma; constar do lockfile não implica que todas sejam instaladas ou executadas em um mesmo container. Em builds Alpine ARM64/x64, verificar a variante musl efetivamente instalada.

## 5. Outras atualizações com versão ou digest

| Componente | Antes → Depois | Onde | Finalidade e efeito | Verificação residual |
| --- | --- | --- | --- | --- |
| `org.jacoco:jacoco-maven-plugin` | 0.8.15 → **0.8.16** | `pom.xml` | Instrumentação e relatórios de cobertura de testes Java; **não é dependência de runtime do servidor** | Verificar relatório de cobertura no build consolidado |
| `actions/setup-java` | v6.1.0 (`b843ebf9…`) → **v6.2.0** (`77dd5b2c…`) | `.github/workflows/ci.yml`, `e2e.yml` | Provisionamento da distribuição Temurin Java 21 no CI; SHA pin preservado | Verificar workflow real quando runners estiverem disponíveis |
| `python:3.14-alpine` | digest `f6a589d4…` → **`python:3.15-alpine`**, digest `a0f2e268…` | `docker-compose.llm-stub.yml` | Interpretador do stub local que simula API de modelo em testes. Python 3.15 já é versão estável em 13/11/2026; não implica ativação de IA no beta | Subir stub isolado e executar integração sintética |
| `grafana/otel-lgtm` | 0.37.0 (`57b5ab1c…`) → **0.40.0** (`72e05804…`) | `docker-compose.observability.yml` | Stack local Grafana/OTel para inspecionar logs, traces e métricas | Testar ingestão OTLP, dashboards e não expor serviço sem autenticação na Internet |
| `node:24-alpine` | digest `06d7adf3…` → **`8a32c8cf…`** | `Dockerfile`, `web/Dockerfile` | Imagem base fixada por digest para instalar dependências, compilar frontend e executar Node/Next. Tag major `24-alpine` mantida | Rebuild, identificar versões internas, scan atualizado das imagens de runtime e compatibilidade com CPU alvo |

**Digests completos das imagens Node:**  
Anterior: `sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53`  
Novo: `sha256:8a32c8cf649a49915a66e81e7a609223c708d0adabf288ee3f4077d765542f85`

**Atenção:** atualização de digest não é prova automática de correção de CVE. Conferir inventário/SBOM e versão do `npm`/pacotes embutidos nas imagens realmente construídas, inclusive o pacote global `tar` acompanhado na #254.

## 6. Proposta não integrada: TipTap (#327)

A PR #327 propunha:
- `@tiptap/extension-text-align` 3.32.0 → 3.33.0 — alinhamento de texto no editor.
- `@tiptap/react` 3.32.0 → 3.33.0 — integração do editor com React.
- `@tiptap/starter-kit` 3.32.0 → 3.33.0 — conjunto base de extensões/formatos do editor.
- Atualização em conjunto de várias dependências internas TipTap/ProseMirror no lockfile.

**Decisão:** fechada sem merge. No workflow CI 42609165998, o job frontend efetivamente falhou em `src/features/dashboard/components/book-dashboard-revocation.test.tsx`, pois não localizou a label `Contribuidor`; o build foi pulado. O teste é de dashboard e **não prova que a regressão foi causada pelo TipTap**. No entanto, esta proposta não foi aprovada por falta de evidência em uma branch posterior ao redesign recente. Solicitar nova PR baseada em `master`, coordenada com a [#355](https://github.com/carloshgalves/IWrite/issues/355), cobrindo seleção, cursor, preservação do texto, autosave, rollback, histórico, cenas longas e testes de acessibilidade. Release oficial: https://github.com/ueberdosis/tiptap/releases.

## 7. Segurança, qualidade e pendências de liberação

1. **Retestar o master consolidado:** `npm ci`, Vitest, lint, `npm run build`, E2E essenciais do editor e navegação; backend Maven com PostgreSQL isolado e testes de integração. O último PASS registrado em PRs separadas não substitui esses testes.
2. **Security/supply chain:** gerar SBOM, atualizar base Trivy e analisar imagens finais sem silenciar alertas. A #254 permanece aberta, incluindo exceções Spring e outros HIGH/CRITICAL; mudança Next não encerra esse escopo.
3. **Dependabot Dependency Review:** não classificar falha de entitlement como análise de dependência aprovada. Documentar ferramenta substituta com validação equivalente antes de estabelecer novo gate.
4. **Docker e observabilidade:** executar smoke do stub e OTel LGTM novos. Stack de observabilidade local não possui autenticação; não publicar diretamente.
5. **Deploy beta:** repetir validação nos containers da topologia aprovada, incluindo HTTPS, cookies, CORS, headers de cache, backup/restore e rollback conforme a #274.
6. **Integridade dos lockfiles:** os merges foram aceitos pelo GitHub, mas a instalação final `npm ci` ainda deve confirmar consistência operacional do `package-lock.json`.
7. **Risco do editor:** não atualizar TipTap somente pela versão. Reavaliar a #327 em PR futura, com evidências de regressão adequadas.

## 8. Referências verificáveis

- PRs integradas: [#369](https://github.com/carloshgalves/IWrite/pull/369), [#368](https://github.com/carloshgalves/IWrite/pull/368), [#326](https://github.com/carloshgalves/IWrite/pull/326), [#324](https://github.com/carloshgalves/IWrite/pull/324), [#323](https://github.com/carloshgalves/IWrite/pull/323), [#325](https://github.com/carloshgalves/IWrite/pull/325), [#370](https://github.com/carloshgalves/IWrite/pull/370).
- PR fechada: [#327](https://github.com/carloshgalves/IWrite/pull/327).
- [Next.js v15.5.29 — release oficial](https://github.com/vercel/next.js/releases/tag/v15.5.29).
- [Python 3.15.0 — release oficial](https://www.python.org/downloads/release/python-3150/).
- [JaCoCo — releases](https://github.com/jacoco/jacoco/releases).
- [GitHub actions/setup-java — releases](https://github.com/actions/setup-java/releases).
- [TipTap — releases](https://github.com/ueberdosis/tiptap/releases).
- [#254](https://github.com/carloshgalves/IWrite/issues/254) e [#274](https://github.com/carloshgalves/IWrite/issues/274).

**Interpretação final:** as sete PRs de manutenção foram integradas e nenhuma dependência npm foi adicionada/removida nesta rodada. O relatório registra o *que mudou*, *para que serve* e *o que ainda precisa ser comprovado*; não é um atestado de prontidão do beta.
