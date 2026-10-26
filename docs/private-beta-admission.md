# Admissão do beta privado (#275)

O cadastro fecha por padrão após a V39. Para admitir uma conta nova, o backend exige inscrições abertas, autorização privada para o email normalizado e uma das dez vagas. A autorização pode ser allowlist temporária ou convite pessoal com código aleatório de 256 bits, SHA-256 persistido, expiração e uso único. Não é convite de colaboração: não concede acesso a livros ou workspaces existentes.

## Configuração e preparação

No ambiente do piloto, ative `SPRING_PROFILES_ACTIVE=beta` (pode ser combinado com outros perfis de produção) e mantenha `IWRITE_BETA_ADMISSION_REQUIRED=true`, que já é o default. O perfil `beta` recusa startup se essa proteção for desligada. `false` existe exclusivamente para desenvolvimento local e testes do contrato anterior; nunca use no piloto. Não habilite identidade fixa de desenvolvimento, seed demo ou provisionamento de credenciais no beta. HTTPS, cookies Secure, CORS, banco privado e desativação de serviços dev pertencem ao gate de implantação #279.

A V39 não altera contas, credenciais, sessões, manuscritos ou memberships existentes. Antes de abrir inscrições, faça inventário privado dessas contas: identifique explicitamente contas admin/test e inclua cada autor externo já existente no registro de participantes com `enroll-existing`. Não classifique por Persona, nome ou parâmetros enviados pelo browser. Se houver mais de dez autores externos já existentes, mantenha inscrições fechadas e resolva o inventário antes de iniciar o piloto. Login continua funcionando, inclusive com inscrições fechadas; esta mudança controla admissão, não revogação de contas existentes.

## Operação privada

Execute `python3 tools/beta-admission.py <ação>` a partir de uma máquina autorizada a acessar o PostgreSQL. Requer Python 3 e `psql`. Configure conexão por `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` e um `PGPASSFILE` privado (0600); não coloque senha na linha de comando. Use uma credencial de operação com permissão para os ajustes de logging da sessão e DML dessas tabelas. O aplicativo não expõe API de emissão/gestão. Todas as operações usam o mesmo lock do cadastro.

A ferramenta pede o email sem eco no terminal; automação pode fornecer `IWRITE_BETA_EMAIL` por secret privado. Exemplos sem contatos reais:

```bash
python3 tools/beta-admission.py status
python3 tools/beta-admission.py enroll-existing
python3 tools/beta-admission.py invite --ttl-hours 72 --token-file /caminho/privado/convite.txt
python3 tools/beta-admission.py allow --ttl-hours 24
python3 tools/beta-admission.py open
python3 tools/beta-admission.py revoke
python3 tools/beta-admission.py close
```

`invite` cria um arquivo novo com modo 0600 e grava o código somente ali. Entregue o código e o email destinatário por canal privado e autenticado; o participante cola o código no formulário `/register` e escolhe a própria senha. Nunca coloque código em URL/query string, logs, traces, analytics, screenshots, Issues ou PRs. Remova o arquivo após a entrega. A ferramenta não imprime contatos, hashes nem SQL de erro. Verifique também captura de comandos/auditoria externa do ambiente: configurações de telemetria não devem capturar argumentos de SQL nem bodies HTTP de autenticação.

`allow` dispensa código para aquele email até a expiração. Allowlist não prova posse de caixa postal: use somente no onboarding assistido em que essa identidade tenha sido verificada por canal privado; prefira `invite` para entrega remota. O backend normaliza espaços nas bordas e caixa ASCII, sem equivalência de aliases ou Unicode. Nenhum email de participante deve ser versionado.

`revoke` invalida autorização ainda não consumida. Reemitir com `invite` ou `allow` substitui uma autorização não consumida e invalida seu código anterior; autorizações consumidas não são reabertas. `close` impede novas admissões após transações já em andamento terminarem; login/sessões existentes continuam. Revogar convite não remove conta já admitida. Suspensão de conta é operação distinta e não faz parte da #275.

O teto é cumulativo: até dez participantes durante este piloto, excluindo contas admin/test legadas não inscritas no registro. Todas as contas novas criadas pelo fluxo restrito contam, qualquer que seja sua Persona. Uma exclusão de conta anonimiza sua vaga e não libera uma décima primeira admissão. A ferramenta recusa inscrição de conta existente quando não há vaga. Não apague/reinicialize vagas para reabrir o piloto. Encerramento, retenção e exclusão de dados seguem as decisões de privacidade da #114.

## Garantias e validação

O lock de `beta_admission_policy` serializa a autorização e o consumo entre processos/instâncias. A mesma transação cria User, credencial, workspace, membership, Persona, vaga, consumo e sessão; falha de autenticação/sessão desfaz o conjunto. Slots únicos de 1 a 10, FK e unicidade de usuário no PostgreSQL impõem o teto também no banco. Expiração é verificada com o relógio real após espera por lock e novamente no consumo. Ausência, expiração, revogação, consumo, lotação e conta já existente devolvem o mesmo 403 genérico no modo restrito. CSRF e rate limits existentes continuam ativos.

`BetaAdmissionIntegrationTest` cobre HTTP direto, normalização, tentativa de autoridade pelo cliente, isolamento do workspace, login após fechamento, códigos inválidos/de outro email/reutilizados, rollback, corrida de 12 admissões, corrida pelo mesmo código e expiração após lock. `BetaAdmissionMigrationIntegrationTest` testa V38→V39 com dados legados e constraints reais. Os testes anteriores mantêm opt-out explícito para continuar exercitando seus contratos de cadastro, autenticação e ownership de sessão sem trocar o cenário original.

O E2E usa somente `tools/seed-beta-e2e.sql`, em banco novo e descartável, e o próprio SQL recusa execução fora de `iwrite_e2e` (cenário negativo verificado no workflow): três convites sintéticos de uso único para tentativa inicial e retries do Playwright. Nunca rode esse seed em produção. A suíte prova cadastro autorizado, sessão restaurável, biblioteca isolada e recusa por browser/API. O spec de cadastro desativa captura de trace/vídeo/screenshot para não registrar códigos e credenciais.

A V39 é aditiva. Para rollback de aplicação, feche inscrições primeiro e mantenha bloqueado `POST /api/auth/register` no proxy durante qualquer rollback para binário anterior à #275, pois esse binário não conhece o gate. Não remova tabelas nem reverta schema ad hoc; Flyway continua sendo o mecanismo de evolução.
