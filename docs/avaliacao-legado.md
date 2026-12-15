# Avaliação técnica do legado FootBras Manager

## Parecer e limites

Recomendação: reaproveitamento seletivo com fundação modular, não descarte integral nem adoção integral do legado. Há implementação real de várias funcionalidades e testes que podem economizar trabalho. Entretanto, copiar toda a aplicação e acrescentar sistemas preservaria acoplamento, regras rígidas de competição e diferenças de simulação incompatíveis com a direção atual. Criar uma nova fundação não significa reescrever todas as regras: módulos suficientemente isolados podem ser portados após testes.

Esta é uma revisão estática do backup fornecido. Não foram executados instaladores, executáveis, runtime, servidor, scripts de build, jogo ou testes. Não houve validação visual em execução, benchmark ou calibração estatística. Saves pessoais não foram abertos. As conclusões descrevem caminhos de código examinados, não certificam estabilidade, segurança completa, correção ou desempenho do jogo.

## Origem e cópia preservada

O arquivo externo é `FootBras-Backup-Completo-2026-12-14.zip`, com nove entradas. A análise usou principalmente o ZIP interno `01 - Jogo original e patch/Codigo-fonte-e-backup-completo.zip`, com 461 entradas. Seu SHA-256 calculado foi `b806b83f3dd5d60030fc27c4ac7e17bb1178f7596be7d2c4ab1b45eb769ba24e`, igual ao manifesto fornecido. Isso verifica correspondência interna, não autenticidade do autor nem ausência de conteúdo indesejado.

Uma cópia de referência dos textos, fontes e testes está em [referencias/footbras-legado](../referencias/footbras-legado/). Foram preservados 244 arquivos, com inventário de hashes em `inventario-origem.json`. Não foram copiados para essa referência executáveis, runtime Node, DLLs, imagens, áudios ou bancos SQLite. Portanto, essa cópia não é uma distribuição executável e vários testes exigirão fixtures e ativos adicionais. Os scripts preservados são material de análise, não comandos aprovados para execução automática.

O banco Brasfoot Next enviado anteriormente foi preservado, ainda compactado e sem alterações, em `referencias/brasfoot-next/database-main.zip`. Ele continua sendo a fonte pretendida; não foi substituído pelo patch do legado.

## Stack efetivamente encontrada

O frontend do legado é HTML, CSS e JavaScript sem React, com scripts globais e módulos que em alguns casos também exportam API CommonJS. Há servidor local Node em `preview-server.cjs` e persistência SQLite em `sqlite-storage.cjs`, incluindo documentos JSON de carreira. O aplicativo Windows usa C# WinForms e WebView2 para abrir a interface e iniciar o servidor Node local. Não é uma aplicação Electron.

Evidências: [instruções do código](../referencias/footbras-legado/LEIA-ME-CODIGO.txt), `Fontes/Original-FootBrasDesktop.cs`, linhas 16–28 e 44–65; `Jogo-original/sqlite-storage.cjs`, linhas 35 e 191–205.

Não há motivo para obrigar a nova implementação a usar React ou Electron só porque foram sugeridos antes. A plataforma desejada e o custo de manter ou migrar esse empacotamento devem ser decididos separadamente.

## Funcionalidades realmente encontradas

Há código para elenco e formações, partida ao vivo, motor por posses, calendário, classificação, divisões, copa, contratos de jogadores, transferências, finanças, IA financeira, patrocínios, estádio, categorias de base, treinamento, moral, evolução, histórico de carreira, editor e persistência. A presença do código não prova que cada fluxo esteja concluído ou livre de bugs.

O README e o relatório de interface de outubro descrevem uma versão antiga de 19 rodadas. Não representam adequadamente todo o código atual, que contém duas divisões e 38 rodadas. As instruções do backup são mais recentes, mas nenhuma documentação deve substituir testes da revisão efetivamente usada.

## Motor de partidas

O `match-engine.js` já contém a sequência saída, progressão por corredor, chance e finalização. Usa adequação posicional, qualidade, características, fadiga, planos táticos e estatísticas, incluindo xG de modelo interno. Isso é referência útil e mais elaborado do que um simples sorteio de placar. Não há demonstração nesta revisão de que o xG interno ou as probabilidades estejam calibrados com futebol real.

O motor depende de globais como clube controlado, elenco, formações e funções do jogo ao vivo. O mesmo arquivo também renderiza estatísticas no DOM. Em `script.js`, renderizar a escalação altera `club.strength`, fazendo uma operação visual modificar dados usados por outros sistemas. Evidências: `match-engine.js`, linhas 7–22, 137–142 e 217–221; `script.js`, linhas 287–294.

Sorteios usam `Math.random()` diretamente, sem gerador por partida com estado serializável. Falta, portanto, a garantia de reprodução por semente exigida pelo novo projeto. Evidências: `match-engine.js`, linhas 26–43, 95–105 e 137–191; `live-match.js`, linhas 68–96 e 147–154.

Há uma distinção importante: as partidas de liga da rodada compartilham o motor por posses, mas a copa da IA usa `CupCore.simulate`, com Poisson e força agregada, enquanto a copa do usuário usa a partida ao vivo. Não afirmar que toda IA usa outro motor; a divergência identificada é especificamente nesses caminhos de copa. Evidências: `live-match.js`, linhas 147–154; `cup-game.js`, linhas 27–47; `cup-core.js`, linhas 56–61.

Recomendação: preservar como referência os cálculos setoriais e decisões táticas; extrair um núcleo sem DOM, áudio, save ou globais; injetar RNG; usar a mesma função de avanço para todas as partidas. Se a extração exigir recriar quase todo o fluxo, implementar núcleo novo e portar regras isoladas. Não transportar o motor inteiro sem essa prova.

## Calendário, competição e dados

Calendário e classificação são bons candidatos para adaptação. Contudo, `divisions-core.js`, linhas 5–14, exige 20 clubes por divisão, cria 38 rodadas e codifica dois níveis com quatro acessos/rebaixamentos. Outras regras também usam números e datas fixos. Isso não suporta automaticamente um universo com múltiplos países ou quatro divisões.

O modelo de dados do legado tem `overall`, posições como GOL/ZAG e diversos elencos indexados pelo nome do clube; a amostra Brasfoot Next usa GK/CB/FB/MF/FW, país FIFA, potencial e características. Não há importador Brasfoot Next pronto demonstrado. É necessário adaptador explícito, identidade estável e regra aprovada para gerar atributos que a fonte não fornece diretamente. Potencial não equivale a força atual. Evidências: `script.js`, linhas 1–38 e 1140–1144; `database-core.js`, linhas 1–10; comparação com [fonte-de-dados.md](fonte-de-dados.md).

## Finanças, patrocínios e mídia

Há livro-caixa por clube, valores monetários inteiros, categorias, identificadores para evitar duplicação simples e transporte de caixa entre temporadas. São padrões bons para reaproveitar. Evidências: `finance-core.js`, linhas 39–63; `season-core.js`, linhas 89–100.

O patrocínio `principal` corresponde funcionalmente ao master. Os outros espaços identificados são `treino` e `regional`, não manga. Contratos de catálogo dividem o valor em 80% garantidos e 20% de bônus condicionado às metas. Esse percentual é regra do legado, não parâmetro aprovado para o novo jogo. Evidências: `commercial-core.js`, linhas 65–80 e 173–176; `sponsorships.js`, linha 19.

Vitórias podem contar para uma meta acumulada, mas o bônus é pago no final do contrato se as condições forem atingidas. Não equivale ao bônus liquidado por cada vitória solicitado pelo responsável. Há TV anual parcelada, porém não foi identificado nesses caminhos um fundo coletivo da liga com rateio nem PPV separado. Evidências: `commercial-core.js`, linhas 102–107, 164–185.

Riscos a corrigir antes do porte incluem contratos reprecificados após assinatura, metas de caixa avaliadas em sequência conforme ordem dos contratos, assinatura tardia com semânticas distintas para total fechado e mensalidade proporcional, e validação incompleta entre valor contratado, obrigações e pagamentos. O filtro de categoria também pode excluir clubes classificados como mundial, pois o catálogo trata outras categorias. Evidências: `commercial-core.js`, linhas 32–53, 65–80, 150–176 e 191–199; `sponsor-catalog.js`, linha 7; `club-category.js`, linhas 3–10.

Recomendação: aproveitar conceitos e funções pequenas do livro-caixa e catálogo, mas criar contrato comercial explícito, liquidação cronológica e idempotente por evento e regras próprias para master/manga, TV coletiva e PPV. Não portar o sistema inteiro como se já atendesse ao requisito.

## Continuidade dos clubes e reputação viva

Há preservação real de elenco na troca de clube e de caixa, infraestrutura e histórico na virada da temporada. Nos caminhos examinados, não foi encontrada regra explícita mandando o antigo clube voltar automaticamente ao nível inicial. Isso é um ponto positivo do legado e não deve ser descartado. Evidências: `coach-offers-core.js`, linhas 19–25; `season-core.js`, linhas 65–100.

Por outro lado, `club-category.js`, linhas 3–10, usa categoria explícita ou listas fixas de nomes, sem evolução integrada por títulos e trajetória. Essa categoria participa do comercial. Há também assimetrias entre estado de jogadores externos e controlados e atualizações não uniformes de força. Portanto, continuidade de elenco não equivale ao sistema completo de reputação viva desejado.

A IA financeira já considera previsão de caixa, reservas, proteção de elenco e decisões de compra/venda. É material útil, mas contém parâmetros fixos de divisão, calendário e referência financeira inicial; precisa ser reavaliada para administrar capacidades atuais sem uma âncora permanente ao porte inicial. Evidências: `financial-ai.js`, linhas 6–26 e 39–97; `transfer-engine.js`, linhas 17–20 e 99–142.

## Saves e testes

SQLite utiliza transações, hash dos documentos e mecanismos de recuperação. A fila `campaign-save-queue.js` existe no ZIP e foi verificada diretamente: mantém uma gravação ativa e o snapshot pendente mais recente. Uma omissão na extração inicial de textos foi corrigida; não é arquivo ausente do backup.

Esses cuidados não resolvem todos os conflitos. O PUT de campanha recebe snapshot completo sem revisão esperada de carreira no caminho examinado, e o armazenamento não impede toda sobrescrita dentro da mesma temporada por cliente desatualizado. Migrações econômicas também podem alterar contratos antigos. Evidências: `preview-server.cjs`, linhas 172–178; `sqlite-storage.cjs`, linhas 248–264 e 376–407. O servidor escuta em loopback; não deve ser exposto em rede por pressuposto.

O ZIP contém 39 arquivos `test-*.cjs`, além de scripts de auditoria de entrega e self-test no código do aplicativo Windows. Foram lidos exemplos, não executados. Há testes de fila de save, finanças, estabilidade, copa e múltiplas temporadas. Alguns dependem de banco e saves específicos; por exemplo, `test-three-seasons-audit.cjs` usa fixture retirada de saves e adiciona recursos financeiros em memória para exercitar futebol sem demissão financeira. Portanto, esse teste não prova sozinho o equilíbrio econômico normal.

Não é correto afirmar que o projeto não possui testes. Também não é correto tratá-los como aprovados nesta revisão. Para execução futura, preparar cópia descartável, runtime confiável e fixtures sintéticas, sem apontar para saves reais do usuário. Medir cobertura dos requisitos novos e resultados da revisão atual.

## Estratégia recomendada

Manter o legado intacto como referência e começar por uma prova de extração pequena: calendário/classificação ou núcleo do livro-caixa. Acrescentar testes independentes e comparar comportamento com regras documentadas. Não migrar a UI, motor, economia e save de uma vez.

Em seguida, criar núcleo de carreira com identidades estáveis, save básico e RNG por partida. Avaliar o custo real de extrair o motor por posses. UI e estilos podem servir como referência ou ser adaptados conforme a tecnologia escolhida; esta revisão não validou visualmente as telas em execução. Caso se escolha React, o JavaScript de DOM não vira componente React automaticamente.

Editor, estádio, treinamento, base e mercado são candidatos para revisões posteriores e não obrigações do primeiro marco. Licenças e autorização do colaborador para reutilizar código e ativos precisam ser confirmadas. Licenças de Node/WebView2 no pacote não equivalem a licença do código inteiro nem dos escudos e fotos.

A decisão final é condicional: se o objetivo fosse continuar um jogo Windows local com escopo muito semelhante, adaptar o legado seria uma opção concreta. Para o escopo modular, banco Brasfoot Next, competições flexíveis e reputação viva, a preferência técnica é nova fundação com porte seletivo. Não há estimativa confiável de percentual reutilizável ou prazo sem a prova de extração.

## Referências de código

Todos os caminhos de código citados nesta avaliação são relativos a `referencias/footbras-legado/`. Entradas principais para continuidade são [motor](../referencias/footbras-legado/Jogo-original/footbras-manager/match-engine.js), [comercial](../referencias/footbras-legado/Jogo-original/footbras-manager/commercial-core.js), [finanças](../referencias/footbras-legado/Jogo-original/footbras-manager/finance-core.js), [temporada](../referencias/footbras-legado/Jogo-original/footbras-manager/season-core.js), [categorias](../referencias/footbras-legado/Jogo-original/footbras-manager/club-category.js) e [inventário de origem](../referencias/footbras-legado/inventario-origem.json).
