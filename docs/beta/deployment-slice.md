# Fatia inicial de configuração para o beta privado (#279)

Critérios desta fatia, definidos antes da implementação:

- O profile `beta` exige configuração externa válida para banco e origem HTTPS, cookie Secure e admissão restrita; combinações de identidade de desenvolvimento, demo, IA ou integrações indevidas falham na inicialização.
- A configuração de deployment é separada da stack local: banco sem portas publicadas, volume e rede próprios, sem senhas locais, e somente a aplicação é acessível à borda configurada pelo operador.
- Testes negativos verificam ausência e configurações inseguras; configurações válidas e o profile local continuam verificáveis.
- O proxy, a origem e TLS reais dependem da topologia aprovada; não assumir cabeçalhos encaminhados confiáveis de clientes.
- A interface não oferece análise de IA indisponível; eventual mudança de interface será uma PR separada.

Ainda pendente em #279: escolha de provedor, custo, responsável, domínio e TLS reais; secrets e rotação no provedor; separação operacional de ambientes; backup externo e retenção; monitoramento e alerta; testes reais de implantação, smoke, rollback e restauração isolada com evidências. Esta fatia não autoriza receber manuscritos ou abrir o beta.

## Preparação operacional

`docker-compose.beta.yml` usa prefixo de projeto `iwrite-beta-` e exige identificador de instância próprio, referência de imagem, porta local dedicada, origem HTTPS aprovada e credenciais externas. A aplicação participa também de uma rede dedicada à borda para publicar somente a porta frontend em loopback; o backend escuta apenas no loopback do container e o banco participa somente da rede privada, sem porta publicada. O volume pertence ao projeto beta e nunca deve ser removido durante atualização ou rollback. Não use a stack local como base nem compartilhe suas credenciais ou armazenamento.

A borda HTTPS ainda precisa ser escolhida e configurada para aceitar tráfego público e encaminhar somente para o loopback. O servidor Next remove headers de encaminhamento fornecidos pelo cliente; atrás de uma borda, o rate limiter verá a borda como origem compartilhada. Não habilite confiança em headers externos sem implementar e testar uma cadeia de confiança da topologia escolhida. A configuração é preparação, não evidência de deploy seguro; valores via ambiente devem vir do mecanismo de secrets aprovado, nunca de arquivo compartilhado. Nenhuma URL ou provedor está decidido aqui.

Use apenas `scripts/beta/compose.sh config` e `scripts/beta/compose.sh up` para esta configuração: o wrapper fixa o nome efetivo do projeto e recusa recursos com labels ou nomes de outro projeto. Invocar `docker compose` diretamente com `-p` ou `COMPOSE_PROJECT_NAME` pode sobrescrever o nome do projeto e é proibido. A checagem é operacional, não substitui exclusividade de acesso ao Docker nem validação da hospedagem escolhida.

O guard de overrides do banco inspeciona fontes Spring enumeráveis presentes no runtime previsto (arquivos e variáveis de ambiente). Não conecte fontes adicionais não enumeráveis de propriedades a este deployment sem implementar e testar sua validação antes de aceitar dados. O host e as políticas de execução devem impedir concorrência de outros operadores Docker entre a inspeção do wrapper e o `up`.
