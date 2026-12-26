# Recuperação local de rascunhos (#278)

O editor grava sincronicamente alterações textuais pendentes antes do debounce do autosave, inclusive enquanto um save está em andamento. O indicador **Salvo** depende da confirmação do backend e não aparece enquanto há alterações mais recentes. O aviso de saída do navegador é uma proteção adicional; navegadores podem suprimi-lo.

## Recuperar

Após falha de rede, erro do servidor, F5 ou fechamento da aba, abra novamente a mesma cena com a mesma conta e workspace. Depois de confirmar sessão e acesso no servidor, IWrite oferece **Recuperar rascunho** e uma prévia. Recuperar carrega o texto no editor; **Salvar conteúdo** envia ao servidor. A cópia local é removida apenas quando o texto atual é confirmado, descartado explicitamente ou quando uma regra de limpeza se aplica.

F5 completamente sem rede pode mostrar a página de erro do navegador. A cópia sobrevive: volte ao endereço da cena quando houver conexão, valide a sessão e recupere. Esta fatia não instala PWA, não armazena a interface autenticada em cache e não autentica offline. Uma falha de revalidação oculta o editor sem relaxar o isolamento existente.

A operação pendente preserva sua requisição imutável, inclusive `operationId`, origem e revisão, para repetir uma confirmação perdida sem duplicar versões/ledger. Se houve nova digitação durante a requisição, a repetição confirma primeiro a operação antiga; o texto mais recente permanece pendente para o próximo save. Nunca se reutiliza o mesmo identificador para um payload diferente.

Uma revisão mais recente bloqueia o autosave e a substituição manual direta. **Comparar versões** mostra os dois textos. **Usar rascunho sobre a revisão atual** revalida acesso e revisão; só depois **Salvar conteúdo** confirma a substituição. Outra edição concorrente continua protegida pelo `contentRevision` do backend. Não há merge automático. Abas diferentes mantêm cópias distintas para não apagar silenciosamente o trabalho umas das outras.

## Privacidade, retenção e limites

- Armazenamento: `localStorage`, namespace exclusivo `iwrite.draft.v1`, particionado por chave opaca conta+workspace fornecida pelo backend, livro, cena e identificador da cópia. Não usa `sessionStorage`, email, nomes de workspace ou identificadores de sessão como autoridade. `draftScope` nunca é aceito pelo backend para autorizar operações.
- Cada rascunho contém somente texto/JSON pendente, revisão de origem, metadados locais e eventual requisição pendente. Não se replica o manuscrito inteiro nem se registra texto em logs, auditoria ou analytics.
- Limite conservador UTF-16: **1 MiB por registro**, incluindo a operação pendente, e **4 MiB no total**, compartilhados com os rascunhos catalográficos abaixo. Ao exceder o limite, bloquear armazenamento ou faltar quota, o editor avisa que a cópia falhou e preserva a cópia anterior. Copie o texto antes de sair. A disponibilidade de armazenamento não bloqueia o save online.
- Retenção: **7 dias desde a última atualização local**. Registros vencidos/corrompidos são removidos ao abrir o IWrite, inclusive na tela de login, ou na próxima leitura de recuperação; não há limpeza enquanto o navegador está fechado. Limpar dados do site, navegação privada, remoção pelo navegador ou perda do dispositivo podem destruir a cópia.
- Logout e troca de conta/workspace removem as cópias, mesmo que a resposta do logout se perca. Uma sessão que termina sem logout (expiração, revogação ou reinício do servidor) encerra a tela, mas **conserva as cópias para a mesma conta e workspace**: só voltam a aparecer depois de novo login e de o servidor confirmar o acesso à cena, e são apagadas se outra conta entrar. Anúncios de mudança de sessão entre abas ocultam a interface para revalidar a sessão; a limpeza acompanha a identidade confirmada, para não apagar um rascunho novo da conta que acabou de entrar em outra aba. Uma perda temporária de rede/HTTP 5xx conserva os rascunhos. Negação de acesso à cena (403/404 ou `canEditContent=false`) remove suas cópias. Respostas atrasadas não podem recriar conteúdo limpo após o encerramento da sessão.
- Texto é armazenado **sem criptografia**, acessível a quem controla este perfil do navegador ou scripts na mesma origem. Evite equipamentos compartilhados; logout apaga a recuperação pendente. Se a sessão cair e ninguém voltar a entrar, a cópia continua legível nesse perfil até a retenção vencer. Não armazene manuscritos reais no piloto antes do gate de privacidade e release da #274.

## Alternativa de emergência

**Exportar manuscrito** → Markdown/TXT/DOCX baixa somente o conteúdo já confirmado no servidor. Verifique o arquivo baixado. Exportação não inclui o rascunho pendente: primeiro confirme o save ou copie manualmente seu texto. Um download local não substitui backup operacional e restore drill (#85/#274).

A fila offline completa, lease de autorização para consulta offline, PWA e colaboração offline continuam na #111. QA humano pós-deploy em Edge/Chrome e aprovação do piloto continuam nos gates #276/#274; execução automatizada de navegador não substitui aprovação humana.

## Personagens, itens e localizações (#337)

Os três formulários gravam os campos alterados no dispositivo, usando o mesmo `draftScope` autenticado, limpeza de sessão, retenção de sete dias e limite compartilhado descritos acima. O namespace `iwrite.catalog-draft.v1` separa livro, tipo, entidade (ou criação) e cópia da aba. Ao retornar ao cadastro após a consulta autorizada, a cópia mais recente é recuperada e o indicador **Rascunho não salvo** permanece visível; quando há várias cópias da mesma ficha, é possível escolher ou descartar cada uma. Somente a confirmação do servidor limpa a cópia submetida. Cancelar fecha o formulário e preserva a cópia; **Descartar rascunho** remove a cópia selecionada após confirmação.

O armazenamento pode falhar por limite, quota ou configuração do navegador. Nesse caso o aviso pede que o usuário copie o conteúdo; enquanto a página permanece aberta, há uma cópia temporária em memória para suportar a reconciliação da sessão. O navegador pode exibir confirmação ao recarregar, mas não pode recuperar essa cópia de memória depois de fechar ou recarregar a página. Logout, troca de identidade e fim da sessão limpam a memória.

A revisão observada localmente impede que uma resposta diferente substitua o formulário sem aviso. Os endpoints catalográficos ainda não impõem revisão esperada no servidor: outra edição pode ocorrer entre a leitura e o save. Essa lacuna está acompanhada na #339; rascunhos locais não são controle de concorrência.
