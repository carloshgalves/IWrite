# Release gate — beta fechado do IWrite para 10 autores

**Atualizado em 20/10/2026.** Fonte de verdade: [issue #274](https://github.com/carloshgalves/IWrite/issues/274). Este documento descreve o **estado do produto e a sequência para um piloto**, não declara um beta já implantado.

## Recorte adotado

- Até 10 **pessoas externas**, em contas e workspaces próprios, criando, planejando, escrevendo, salvando e exportando seus próprios manuscritos.
- Duração inicial sugerida: 2–4 semanas de uso assistido; feedback direto com consentimento.
- **Sem promessa de colaboração completa** (múltiplos workspaces, papéis editoriais, aceite de convites entre usuários), billing, IA paga, edição simultânea, importação Scrivener ou formatos PDF/EPUB.
- IA pode ficar em `SPRING_AI_MODEL_CHAT=none`; não é requisito para validar o editor.
- Antes do uso de manuscritos reais, as pessoas precisam saber limites de salvamento/offline, privacidade, contato de suporte e como exportar seus textos.

## Já entregue no `master@646449b`

- Sessão real por email/senha, cadastro **público** e workspace pessoal;
- livros, hierarquia de seções/capítulos/cenas, Tiptap, revisão otimista, histórico e restauração de versões;
- outline com cena ativa revelada, storyboard, kanban narrativo, notebook, personagens, locais e itens;
- abas e seleção na URL com restauração de posição de leitura; scroll vertical da cena unificado; toolbar e salvar acessíveis no texto longo; loaders locais que preservam estrutura;
- exportação TXT/Markdown/DOCX, métricas e metas de escrita;
- backend e frontend com CI e E2E, observabilidade local e `/ping` que consulta PostgreSQL.

Evidência atual: [Playwright #39431679903](https://github.com/carloshgalves/IWrite/actions/runs/39431679903), **14/14 testes verde**, sem retries, em stack efêmera; CI do merge no `master` passou. O branch de E2E difere do código publicado no `master` somente pelo gatilho temporário de workflow. Isso **não constitui QA humano pós-deploy**.

## Bloqueadores do piloto privado

| Bloqueador | Critério verificável | Issues |
|---|---|---|
| Ambiente seguro e privativo | Hospedagem escolhida e documentada, HTTPS/TLS, cookies Secure, acesso só via frontend/API prevista, CORS correto, banco fora da Internet e credenciais próprias; sem perfil demo/dev; separação test/prod | #91, #78, #76, #75 |
| Cadastro restrito | API nega 11.º usuário / cadastro externo não permitido, mesmo sem usar frontend; fluxo seguro de admissão nominal e revogação | #275 |
| Risco de perda do manuscrito | Falha temporária de rede e F5 não silenciam perda; draft local recuperável ou mitigação explicitamente testada; conflito não sobrescreve versão nova | #111 |
| Backup recuperável | Backup automático fora do host, restauração exercitada em banco isolado, RPO/RTO e retenção acordados | #85 |
| Segurança das dependências | Reavaliar CVEs e exceções do scanner, verificar superfície real e plano de upgrade/mitigação; gates de segurança mantidos | #254, #80 |
| Operação da release | Versão imutável, smoke HTTP + salvamento, rollback e plano de migrations, monitoramento com alertas e runbook de incidentes | #92, #93, #94, #260 |
| Privacidade/feedback/suporte | Informação clara ao participante, canal de solicitação de exclusão/exportação, suporte e incidentes, medição agregada e consentida sem texto privado | #114, #112, #274 |
| QA humano final | Browser real após deploy: cenas extensas, foco, toolbar em janela estreita, save/reload, perfis A/B, rede, exportação e origem da janela de login se reaparecer | #276, #247 |

O `docker-compose.yml` principal é uma **conveniência local**: hoje publica portas 3000/8085/5435 e traz credencial PostgreSQL de desenvolvimento. Não há evidência de hospedagem, TLS, backups offsite, monitoramento externo ou onboarding de 10 escritores realizado. **Nunca usar esse Compose diretamente como configuração pública.**

## Plano de execução

1. **P0 — preservar dados**: escolher topologia/hosting e definir política de inscrição fechada, ambiente e segredos; fechar o acesso público indiscriminado (#275).
2. **P0 — recuperar o que se escreve**: entregar e testar um slice mínimo de resiliência (#111), automatizar backup externo e restaurar num banco novo (#85), verificar segurança (#254).
3. **P1 — publicar com controle**: montar release imutável, HTTPS, smoke, alertas e rollback; definir responsável por suporte e canal de incidentes.
4. **P1 — validar com duas contas externas de teste** antes de admitir todo o grupo; corrigir failures, rodar QA #276, auditoria de dados e testes de isolamento.
5. **Piloto em ondas**: 2 autores primeiro, depois 3, depois os 5 restantes, apenas com gates verdes; coletar problemas por severidade sem expor manuscrito em Issues.
6. **Go/no-go semanal**: ativação (conta→livro→primeira cena salva), taxa de erros de save, incidentes de perda, backup/restore, bugs P0/P1 e feedback qualitativo. Nada de inventar números antes de coletá-los.

## Importante para o computador local

O WSL/Docker local existente é ambiente de desenvolvimento. O fato de uma PR estar mesclada no GitHub **não atualiza um container existente**. O autor pretende executar uma **única atualização/build do frontend** em casa, sem apagar banco e mantendo volumes. Fazer isso com `git status` limpo, `git pull --ff-only` e build exclusivamente da imagem necessária; **não executar `docker compose down -v`**. Este build local **não substitui** a implantação externa nem satisfaz os gates de beta seguro acima.

## Escopo posterior — não bloquear 10 escritores individuais

- #144–#148, #208–#213, #57 — perfis, colaboração avançada, papéis e aceite de convites;
- #65–#71, #110, #113 — importação complexa, comentários editoriais, RAG, export PDF/EPUB, worldbuilding e armazenamento de anexos;
- #73/#74, #120/#121/#122 — SaaS/planos/cobrança/lançamento e publicação.

O beta público #119 exigirá critérios adicionais, principalmente onboarding autônomo, acessibilidade ampla, importação e canais de suporte escaláveis.
