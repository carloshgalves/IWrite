# Restore drill sintético do PostgreSQL (#85)

Este procedimento prova dump/restore entre instâncias descartáveis de PostgreSQL 16
com dados inteiramente sintéticos. Não executa backups de produção, não instala
agendamentos e não satisfaz sozinho os critérios operacionais da #85. A issue
permanece aberta; recuperação de manuscritos reais continua sendo gate da beta (#274).

## Executar

Requer Python 3.10+, Docker CLI e daemon local acessível em
`unix:///var/run/docker.sock`. A imagem `postgres:16-alpine` precisa estar disponível
localmente ou poder ser obtida do registry. Não requer aplicação, Maven ou frontend.

```bash
python3 -m unittest discover -s scripts/database -p 'test_*.py'
python3 scripts/database/restore_drill.py
# Inclui teste real de falha proposital de pg_restore e teardown:
IWRITE_RUN_REAL_RESTORE_TESTS=1 python3 -m unittest discover -s scripts/database -p 'test_*.py'
```

O CLI aceita somente `--help`. Não forneça URLs, nomes de containers, volumes,
credenciais ou dumps existentes: essas entradas são rejeitadas. Variáveis de
endpoint/contexto/TLS do Docker são removidas; configuração e autenticação do
registry permanecem como fornecidas pelo ambiente. Nenhum recurso de desenvolvimento
é utilizado, inclusive `iwrite-cloud-dev-db-1` e `iwrite-cloud-dev_pgdata`.

A cada execução:

1. Registra teardown antes de criar recursos, com nomes UUID e label por execução.
2. Cria uma origem nova, sem rede nem portas, com PGDATA em tmpfs de 256 MiB.
   Verifica configuração e tipo de filesystem efetivo (`stat -f`) antes de usar SQL.
3. Insere duas Workspaces, Books e Scenes sintéticas em um esquema reduzido próprio.
   Valida linhas completas e controles negativos de FK composta e check de revisão.
4. Gera um `pg_dump` custom privado (arquivo 0600, diretório 0700), sem owners/ACLs.
5. Exclui uma Scene na origem e comprova que a verificação detecta a perda.
   Restaura em um segundo PostgreSQL novo e verifica os dados e constraints.
6. Executa `ALTER TABLE ... DROP COLUMN` proposital no destino sintético e comprova
   que a verificação detecta o dano. Restaura o snapshot em um terceiro PostgreSQL
   novo, novamente verificando dados e constraints.
7. Remove o dump e os containers, inclusive em exceções, SIGINT e SIGTERM. Verifica
   ausência dos containers com label da execução e volumes com essa label. Durante
   teardown, SIGINT/SIGTERM são registrados e diferidos até terminar remoção e
   verificação, inclusive se repetidos; os handlers anteriores são restaurados.
   A interrupção produz exit code 1 e `status=failed` mesmo se o cleanup tiver sucesso.
   A ausência de armazenamento persistente é comprovada também antes do dump por configuração,
   inspeção de mounts e filesystem tmpfs, não apenas pela busca de volumes com label.

O script não aplica migrations do IWrite/Flyway e não testa compatibilidade do schema
da aplicação. O esquema sintético existe somente para exercitar o mecanismo de
recuperação e suas relações; não é um backup de homologação/produção. A alteração SQL
destrutiva é uma simulação descartável, não um procedimento para evolução do schema.

## Evidência, medição e falhas

A saída JSON contém `run_id`, início/fim UTC, ID da imagem efetivamente utilizada,
roles com tmpfs comprovado, cenários, tempos por etapa e `cleanup_verified`.
Somente `status=passed`, `cleanup_verified=true` e exit code 0 constituem sucesso.
Registre a saída, exit code, HEAD do repositório e data como evidência do último drill.
O dump e o conteúdo SQL não são escritos nos logs; não arquive o dump.

Os tempos incluem criação, dump, restauração com verificação e cleanup deste pequeno
fixture no host que executou o drill. Não representam RTO de produção. `snapshot_at`
registra quando o dump terminou; não estabelece RPO de produção. Não há intervalo de
backup de produção nem promessa de recuperação de alterações posteriores ao snapshot.
A duração de pull da imagem pode compor a etapa de criação.

Em falha, preserve o recibo com seu status e exit code; corrija a causa e execute um
novo drill. Não trate falha de readiness/isolamento como restore validado. O teste
real opcional injeta uma opção inválida em `pg_restore` no destino novo e exige
falha observada e cleanup verificado, mantendo esse resultado separado do drill
bem-sucedido. Nunca use `docker system prune` ou `docker volume prune`.

SIGKILL, queda do daemon/host e perda de acesso ao socket podem impedir teardown.
Nesse caso `cleanup_verified=false` ou ausência de recibo não provam limpeza. Inspecione
os nomes `iwrite-restore-<run_id>-*` e a label `org.iwrite.restore-drill=<run_id>` usando
o daemon local; remova somente recursos cuja propriedade e execução foram conferidas.

## Caminho operacional ainda pendente

Antes de armazenar manuscritos externos, definir e implementar na infraestrutura
real, com revisão humana:

- Frequência, retenção, expiração e restauração verificável por ambiente; backup
  automático e cópia fora do volume e host primários, com alertas de falha.
- RPO/RTO por ambiente aprovados pelo responsável e medidos com volume representativo,
  incluindo provisionamento, configuração, replay, verificação e retorno do serviço.
- Gestão de secrets e criptografia/chaves, acesso mínimo, transferência e evidências
  sanitizadas. Um dump real pode conter dados pessoais, hashes de senha e outros
  segredos da aplicação mesmo com `--no-owner --no-acl`; essas opções não sanitizam dados.
- Runbook (#94) para congelar escritas, identificar último snapshot íntegro, restaurar
  em destino isolado, validar integridade/schema, reconciliar escritas posteriores e
  autorizar cutover. Exclusão acidental exige também avaliar restauração seletiva e
  conflitos; este drill prova somente restauração integral do fixture.
- Migrations defeituosas (#84): identificar schema/app compatíveis, preservar evidência,
  restaurar snapshot anterior validado e revisar reexecução/correção via Flyway. Não
  aplicar reversões SQL improvisadas sobre produção.
- Coordenação entre banco e Object Storage (#68), incluindo versões/objetos órfãos e
  snapshot coerente; retenção e pedidos de exclusão/LGPD (#114).
- Periodicidade do restore drill real, responsável, local de evidência e critérios de
  escalonamento. Este comando é manual e não configura cron, serviço ou agendamento.

## Protótipo sintético com backup criptografado

`scripts/database/encrypted_restore_drill.py` cria repositório restic local e senha aleatória em diretório temporário privado, captura `pg_dump` custom de um PostgreSQL 16 sintético e usa restic para criptografar e verificar os dados antes de restaurar em outro PostgreSQL novo e isolado. O script aceita **nenhum argumento** de banco, volume ou repositório. É necessário instalar restic separadamente e permitir acesso ao Docker local. Execute `python3 scripts/database/encrypted_restore_drill.py`; a saída JSON não contém senhas nem dados da fixture. O dump em memória e o hash são exclusivamente sintéticos.

Esta é uma etapa experimental, não um backup operacional: não há destino off-host aprovado, política de retenção, agendamento, gestão de chaves, RPO/RTO medidos ou teste de schema real. Não usar para produção. O recibo registra caminho resolvido, versão e SHA-256 do executável restic observado antes e depois da operação; isso identifica o binário, mas não autentica sua origem. Os testes exercitam falha real de gravação e corrupção no repositório temporário; testes de SIGINT/SIGTERM usam colaboradores Docker simulados. SIGKILL e perda do host não garantem limpeza. A issue #85 permanece aberta.

## Drill criptografado com schema real (sintético)

Execute `PATH=/caminho/para/restic:$PATH python3 scripts/database/real_schema_restore_drill.py`
no checkout do IWrite com Java, Maven e Docker locais disponíveis. Não aceita banco,
volume, repositório ou URL de conexão como argumento. Reutiliza o ciclo isolado e o
repositório temporário criptografado do drill anterior. São criados PostgreSQL 16 em
`tmpfs`, sem rede, e um proxy loopback temporário para executar o Flyway e os testes do
backend. Um marcador aleatório vincula o helper Flyway aos bancos do drill. O proxy é
local ao host enquanto o teste executa; execute em uma máquina confiável.

O ensaio aplica as migrations reais, insere dados exclusivamente sintéticos, compara
os dados completos, o catálogo de constraints e as definições de constraints que não são CHECK, e valida os checksums Flyway após
restaurar. Também testa vínculos, constraints de propriedade, unicidade e papel, e acesso aos livros dos
dois autores pelo `BookAccessService`. Simula exclusão após o backup, falha real de
uma migration sintética transacional (divisão por zero), verifica rollback e restaura
novamente em um terceiro PostgreSQL. Nenhuma migration real é modificada. As expressões CHECK não são comparadas textualmente: PostgreSQL pode reescrevê-las
ao restaurar; o ensaio testa exemplos por comportamento. A falha
transacional não reproduz todos os efeitos possíveis de uma migration já confirmada
ou não transacional. O recibo informa o resultado e a limpeza; não contém dados de
manuscrito nem senhas.

O repositório de teste é local e descartável. Este ensaio não demonstra backup de
produção, destino off-host, retenção operacional, RPO/RTO ou recuperação de objetos.
