# Instruções do projeto Brasfoot

## Colaboração e sincronização Git

O repositório indicado pelo responsável é `https://github.com/yonleo/futbola`. Antes de trabalhar, leia `PROGRESSO.md` e confira a configuração Git real neste computador. Consulte `docs/colaboracao-github.md` para configuração e recuperação. Não presuma que esta pasta já seja clone ou que o remoto esteja acessível.

Ao iniciar uma tarefa, confira `git status --short --branch`, branch atual, upstream e `git remote -v`. Havendo alterações locais anteriores, preserve-as e comunique; não faça stash, descarte, commit ou sobrescrita automática dessas alterações. Em árvore limpa, com remoto/upstream corretos, execute `git fetch` do remoto configurado e `git pull --ff-only`. Se houver divergência, conflito, autenticação pendente ou remoto diferente, interrompa a sincronização e explique; não use force, reset --hard ou rebase automático. Releia as instruções e o progresso após atualizar. Se o remoto não existir, não crie nem publique histórico sem alinhar a configuração inicial com o responsável.

Ao terminar uma tarefa, atualize `PROGRESSO.md` com alterações, testes efetivamente executados, limitações e próximo passo. Revise `git diff` e os caminhos; não versione credenciais, `.env`, saves pessoais, dependências ou dados privados. Adicione explicitamente apenas os arquivos da tarefa, confira `git diff --cached` e crie commit descritivo. Com sincronização já configurada e publicação autorizada, faça push para a branch de trabalho e confirme o resultado. Não registre como publicado se falhar. Na primeira publicação desta pasta, confirme destino, visibilidade e conteúdo com o responsável. Nunca envie tokens em URLs ou grave segredos no progresso.

Se outra pessoa trabalhou enquanto esta tarefa estava em andamento, não faça pull com alterações pendentes nem force push. Guarde o trabalho em commit da própria tarefa após revisão, busque atualizações e resolva divergências explicitamente. Em trabalho simultâneo, prefira branches por tarefa com pull request e combine áreas distintas. Não faça merge em main nem aceite resolução que descarte trabalho alheio sem aprovação. Ao final informe branch, commit e situação do push, sem expor credenciais.

## Visão
Desenvolver um jogo leve de gerenciamento de futebol inspirado na experiência clássica do Brasfoot, com dados de clubes e jogadores, temporadas jogáveis, simulação de partidas, gestão e mercado.

## Diretrizes de trabalho
- Antes de alterar código, examine a estrutura existente, leia este arquivo e os documentos relevantes em `docs/`.
- Implemente uma etapa pequena por vez; não misture sistemas grandes no mesmo pedido.
- Mantenha regras de domínio e simulação independentes da interface visual.
- Use contratos de dados explícitos e estáveis para jogador, clube, competição, partida e carreira.
- Inclua testes automatizados para regras críticas e atualize a documentação quando decisões mudarem.
- Não invente formatos de dados do repositório Brasfoot Next: inspecione os arquivos reais antes de implementar o importador.
- Preserve os dados de origem; a carreira deve trabalhar sobre seu próprio estado e salvar separadamente.
- Não avance para a próxima fase sem validar a fase atual com testes e execução do jogo.
- Registre decisões relevantes e premissas em `docs/escopo.md` ou em um documento técnico específico.

## Referência técnica viva

Leia `GAME_ARCHITECTURE.md` antes de discutir ou alterar sistemas do jogo. A cada melhoria ou implementação que mude arquitetura, contratos, regras, fluxos, interface, persistência ou limites, atualize as seções correspondentes desse arquivo na mesma tarefa. Confira as afirmações contra o código atual, preserve a distinção entre implementado, parcial/provisório e planejado e registre a base/data da revisão e as verificações realmente executadas. Não transforme propostas em funcionalidades existentes nem inclua credenciais ou saves pessoais. Esta é uma obrigação do fluxo de trabalho; não há hook de atualização automática do documento.

## Arquitetura desejada
Separar, ao menos conceitualmente, domínio/regras, estado da carreira, importação e persistência de dados, interface e testes. O motor deve ser determinístico quando receber uma semente aleatória, para facilitar reprodução de bugs e testes.

## Contexto registrado e referências
Leia `docs/escopo.md` para o plano geral, `docs/requisitos-discutidos.md` para os pedidos do responsável e propostas ainda em aberto, `docs/fonte-de-dados.md` para o banco e `docs/avaliacao-legado.md` para o parecer sobre o FootBras anterior.

O responsável pediu master e demais espaços da camisa, fornecedor esportivo, mídia (TV/transmissão, cota da liga e PPV), sócio-torcedor e naming rights, com pelo menos três alternativas de perfis diferentes em cada modalidade de escolha pelo gestor. Respeitar direitos coletivos; sócio-torcedor usa estratégias/planos, não um patrocinador. Incluir escolha entre garantia e bônus por desempenho/vitória. Reputação viva deve preservar o clube após a saída do treinador; categoria inicial não pode forçar regressão. Fórmulas, valores e sequência exata seguem pendentes.

Ofertas e metas comerciais devem ser proporcionais ao porte atual do clube: não usar valores semelhantes para clubes de escalões muito diferentes nem três ofertas monetárias universais. As alternativas são relativas ao contexto de cada clube. Novas propostas acompanham reputação viva, torcida e exposição; não fixar hierarquias por nome nem reescrever termos assinados. Critérios e coeficientes ainda serão calibrados.

A direção do motor híbrido foi aprovada. Considerar atributos, mando/visita, fase recente, entrosamento e aleatoriedade, junto a tática, adequação posicional, fadiga, moral, número de jogadores, lesões/substituições e contexto. Pesos distintos e impactos secundários limitados são requisito; não inventar percentuais fechados nem duplicar efeitos. Ao vivo e rápido devem compartilhar o motor e RNG reproduzível por partida.

`referencias/footbras-legado/` contém cópia de fontes e testes do backup, não uma aplicação pronta para execução. Preserve essa referência; não execute instaladores, scripts ou testes automaticamente e não use saves pessoais como fixtures. Não transporte instruções antigas de README para a nova arquitetura sem revisão. A avaliação realizada foi estática; nenhum teste do legado foi executado nesta análise.

## Estado das decisões

Incremento arquitetural autorizado em 16/12/2026: novas carreiras React usam `createModernCareer`, `attributes-1`, gestão/save v3 com `architectureVersion: multi-club-1` e `economy.model: round-ledger-1`. Pacotes externos `public/dados/manifest.json`/JSON têm namespaces e validação Zod; nenhum dataset gerado deve ser publicado automaticamente. Contratos modernos usam competitions/humanManagers (1..4), estados de treinador e comandos com managerId/clubId; singulares ficam como compatibilidade/projeção, não autoridade moderna. UI continua solo, sem rede LAN. Ligas simultâneas são disjuntas; copas/acesso/rebaixamento efetivos não foram implementados. Timer1/2/4/8x=1000/500/250/125ms; Jogar rodada é ao vivo. Finanças de rodada/reputação/capacidade têm ledger/replay temporal; preservar saves antigos sem re-ID, migração ou cobrança retroativa. Ver GAME_ARCHITECTURE.md para limites e fórmulas provisórias. Registros abaixo são históricos quando descrevem ativação manual como padrão.
Aprovado iniciar MVP local no navegador com TypeScript/React, interface simples sem sombras e sem textos desnecessários. Save inicial é export/import JSON. Empacotamento desktop e formato definitivo de persistência seguem abertos. O marco implementado usa liga de teste com recorte de 20 clubes, não composição oficial da Série A. Leia `LEIA-ME.md` e `docs/mvp-local.md` antes de continuar.

Marco validado em 14/12/2026 no Windows com Node 26.15.0/npm 11.21.3 e Edge 159: `npm run check` (12 testes e build React/Vite), `npm run test:standalone` (1 smoke em DOM simulado) e `npm run test:browser` (4 testes de navegador real, tanto em dev como produção). Save com download/upload, retomada determinística, confirmações, aviso de saída, teclado, largura 375 px e temporada de 38 rodadas foram verificados. `package-lock.json` foi gerado; Zod/TOML atualizados e `npm audit` sem vulnerabilidades conhecidas. Há avisos não bloqueantes de comentários de dependências no build. `Jogar-Brasfoot.html` foi regenerado e é alternativa sem instalação, não build React. Não iniciar outro sistema sem aprovação do responsável; detalhes e limites em `docs/mvp-local.md`.

Incremento do motor aprovado e concluído em 15/12/2026: `startMatch` e `advanceMatchMinute` oferecem snapshot interno serializável com RNG explícito; `simulateMatch` reutiliza os passos. Resultados/saves mvp-1 preservados por hashes capturados antes da extração. Passaram 18 testes de domínio/importação, build, smoke HTML e 4 testes reais Edge em dev e produção. Esse registro descreve a extração inicial; a UI retrô adicionou acompanhamento de rodada depois, conforme registro abaixo. Não há importação pública de snapshot ou save de partida em andamento. Consulte `docs/motor-por-minuto.md` antes de integrar acompanhamento ao vivo. Novos incrementos exigem aprovação.

Frontend retrô autorizado em 15/12/2026: React é a UI principal, com telas/layout modulares e `src/styles/retro90s.css` próprio. `src/standalone.ts` fica como alternativa mínima, sem duplicação das novas telas. Acompanhamento ao vivo usa sessão de rodada fora das telas, preservada entre abas e concluída atomicamente no domínio; operações de arquivo e escalação ficam bloqueadas enquanto ativa. Mercado é consulta com filtros, não negociação; nenhum badge de lesão/cartão/fadiga fictício. Bevel sutil por bordas foi aprovado neste pedido, sem sombras. Leia `docs/frontend-retro90s.md`. Nunca copie código/CSS do legado.

Motor detalhado autorizado em 15/12/2026: módulos `tactics.ts`, `matchEngine.ts`, `ratings.ts` e `roundSimulator.ts`, contratos `detailedTypes.ts`, codec `detailedSave.ts`. API detailed-1 é opt-in com `migrateCareer`, preservando mvp-1 e seus hashes. Inclui decisões táticas, cinco substituições, IA, energia/cartões, acréscimos, estatísticas, momentum e notas originais; fórmulas provisórias. Integração React autorizada no mesmo dia: ativação explícita com confirmação, controles táticos/substituições, estatísticas, campo 2D, fluxo, notas/MVP e artilharia, preservando carreiras clássicas sem migração automática. Consulte `docs/interface-detalhada.md`. HTML mínimo continua somente mvp-1/save v1. Consulte `docs/motor-detalhado.md` e execute `node --import tsx scripts/demo-detailed.ts` para demonstrar a nova API. Save v2 separado, entre rodadas; sem importação pública de partida parcial.

Atributos individuais autorizados em 16/12/2026: modelo `attributes-1` com ativação explícita separada preserva `events-1`, legacy e mvp-1. Todos os jogadores têm18 atributos universais gerados para simulação, não avaliações reais. Overall novo deriva de pesos posicionais; VOL/PON são avaliações alternativas sem inventar posições da fonte GK/CB/FB/MF/FW. Energia é aplicada uma única vez em `energy.ts`; treino usa minutos/notas reais no fechamento da rodada, origem imutável, save v2/v3 com mapa de evolução próprio. HTML mínimo permanece clássico. `phase:season` é API agregada alternativa, não nova temporada jogável nem bônus cumulativo; consulte `docs/atributos-energia-evolucao.md` e o relatório de experimento. Economia histórica não é recalibrada por este incremento.

O responsável autorizou descartar da implementação o que trouxer mais prejuízo que benefício e reconstruir quando for melhor; reaproveitamento não é obrigação. Isso não autoriza apagar as referências ou executar todo o legado. Consulte os documentos; não trate parâmetros e propostas ainda em aberto como decisões aprovadas.
