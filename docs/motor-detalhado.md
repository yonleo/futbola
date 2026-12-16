# Motor detailed-1 — domínio puro

## Atualização — 16/12/2026

O documento abaixo registra o perfil inicial detailed-1. O modelo causal `events-1` foi adicionado depois, com parâmetros centralizados, cadeias de posse/setores, bloqueios, recuperações ofensivas e save compacto. Leia `docs/motor-eventos-setores.md` para o comportamento novo. `legacyMatchEngine.ts` preserva o algoritmo anterior; saves sem `simulationModel` continuam nele. Novas ativações explícitas usam events-1, sem converter históricos antigos.

## Escopo e compatibilidade

Pedido de 15/12/2026: táticas reais, substituições, fadiga, estatísticas detalhadas, fluxo por minuto e notas de ações. O motor é TypeScript puro, sem React/DOM, tempo de parede, Math.random ou efeitos de arquivo. As fórmulas são heurísticas originais/provisórias, não o algoritmo oficial de SofaScore, avaliações reais dos atletas ou calibração final de futebol.

O motor `mvp-1` e os saves existentes continuam inalterados. `game.ts` preserva suas funções anteriores e reexporta entradas nomeadas do motor novo. O novo contrato está em `detailedTypes.ts`, também reexportado por tipos em `types.ts`; a migração é explícita em `migrateCareer`. O React oferece ativação explícita do motor detalhado, comandos ao vivo, estatísticas, gráfico e notas; ver `docs/interface-detalhada.md`. O HTML mínimo continua somente mvp-1. O domínio permanece sem biblioteca visual.

## Módulos

- `tactics.ts`: cinco mentalidades, sete estilos, cinco formações com onze funções/coordenadas X/Y 0..100, validador e modificadores limitados com custos/benefícios.
- `matchEngine.ts`: iniciar, `stepMinute`, decisões, pausa/retomada, finalizar, força setorial e posições para campo 2D.
- `ratings.ts`: acumuladores de ações, notas 3..10 com uma decimal, escolha determinística do MVP.
- `roundSimulator.ts`: relógio conjunto, comandos restritos ao clube gerenciado, pausa/retomada, fechamento único, classificação, artilharia, disciplina, cansaço e recuperação explícita.
- `detailedSave.ts`: codec de carreira schemaVersion 2 / engineVersion detailed-1, separado do codec v1. Valida formato, relações, calendário, eventos, estatísticas, sementes históricas, momentum, MVP e totais de artilharia/disciplina.

## Tempo, decisões e determinismo

O início está em 0′; cada passo conclui um minuto. O RNG Mulberry32 vem exclusivamente de `random.ts`; uma partida tem seed e estado próprios. Acréscimos finais são sorteados uma vez no início (3..7 minutos). Não há relógio de parede; pausa não consome RNG. Os jogos avançam pelo mesmo relógio de rodada; os que encerram antes aguardam os restantes sem gerar eventos adicionais. Nesta versão não há acréscimos separados ao intervalo nem expansão dinâmica por interrupção: o sorteio inicial é uma regra provisória explícita.

`applyMatchDecision(state, side, command)` permite alterar os três campos táticos ou substituir jogador no instante atual entre passos, inclusive com a partida pausada. O histórico guarda minuto/lado/comando. `decideRound` só autoriza a equipe controlada. Decisões inválidas lançam erro sem alterar a entrada e sem consumir RNG. Mesmo estado, mesma seed e mesmas decisões na mesma ordem/minutos produzem o mesmo resultado. Snapshots transitórios gerados internamente passam por JSON sem perda; não são importadores de arquivos públicos de partida em andamento.

## Táticas, fadiga e substituições

Cada combinação afeta posse, volume, qualidade, espaços concedidos, passes, precisão, faltas, pressão e consumo de energia nas etapas correspondentes. Não há multiplicador geral de vitória. Formação altera funções e médias setoriais; naturalidade e energia entram no atributo efetivo uma vez. A finalização individual não recebe outro desconto de fadiga depois da qualidade setorial. Expulsões deixam a função vazia no denominador do setor, sem reposição automática.

A mesma sequência de IDs é mantida ao alterar formação: mudar formação não inventa jogadores nem rearranja silenciosamente. `pitchPlayers` fornece coordenadas, energia e nota dos atletas ativos. Coordenadas são relativas ao ataque: y=0 gol próprio, y=100 adversário; espelhamento visual do visitante cabe à apresentação.

Até cinco substituições por equipe, sem limite adicional de janelas nesta primeira regra. Quem saiu ou foi expulso não retorna; reserva não pode já estar em campo; goleiro só entra na função de goleiro. Reserva entra com 100 de energia, conforme o requisito desta etapa. A IA troca os mais cansados por reservas adequados a partir de 55′, em verificações a cada cinco minutos, até o limite; nos 15′ finais protege vantagem ou aumenta a agressividade quando perde. Não altera o time gerenciado automaticamente.

## Eventos, estatísticas e momentum

Passes tentados/concluídos são atribuídos a atletas e agregados; posse acumula frações de minuto e soma 100 entre equipes. Chances geram qualidade, xG, no alvo/fora, gols, assistências/passses decisivos e defesas. Desarmes/interceptações, erros, faltas, cartões e escanteios têm eventos e acumuladores próprios. Segundo amarelo remove o jogador e gera evento vermelho; não há reentrada. Gols sofridos e clean sheet parcial referem-se aos atletas presentes, sem punir reservas que não entraram.

`momentumByMinute` tem exatamente um ponto por minuto concluído, limitado a [-100,100]. Deriva de posse/território perigoso, pressão e chances do passo; não escolhe previamente o vencedor. `eventIds` liga eventos ao minuto, incluindo decisões/substituições entre ticks no instante atual (decisões 0′ ficam em eventos, não existe ponto 0 na série). Zero é normalizado para evitar diferença -0/0 após JSON.

## Notas

Titulares começam visualmente em 6,2; banco em 6,0. Após jogar, baseline 6,2 com variações cumulativas por gols, assistências, chutes, passes decisivos, desarmes/interceptações, defesas/difíceis, erros, gols sofridos e cartões. Clean sheet cresce gradualmente apenas para defesa/goleiro; passes têm contribuição saturada. MVP ignora atletas sem minutos e desempata por ID de forma estável. Não é uma nota oficial nem cópia de serviço proprietário.

## Carreira e persistência

`DetailedCareer` preserva `origin` v1 integralmente no instante de migração. Resultados novos ficam em `results`; classificação combina resultados antigos e novos sem duplicidade. Artilharia inicial recupera gols históricos disponíveis (v1 não tinha assistências/cartões); acumuladores posteriores vêm das ações reais.

Fechamento exige rodada concluída, conjunto de jogos esperado, seeds corretas e carreira idêntica ao início. Uma segunda aplicação é rejeitada. O cansaço final persiste: `recoverPlayers(career, days)` oferece recuperação explícita de 8 pontos/dia (0..30 dias), sem recuperação silenciosa duplicada no fechamento. Suspensões provisórias: um jogo por vermelho e um por ciclo de três amarelos; só diminuem quando o clube disputa uma rodada. Calendário de descanso e regulamento definitivo não estão calibrados.

O save novo usa `encodeDetailedSave`/`decodeDetailedSave`, limite 32 MB; v1 mantém 8 MB e rejeita v2 explicitamente. Não há mudança silenciosa de regras das carreiras antigas. O save detalhado é entre rodadas; salvar uma rodada parcial não é suportado publicamente.

## Executar uma rodada demonstrável

`node --import tsx scripts/demo-detailed.ts` chama a API pública: inicia os dez jogos, muda mentalidade/estilo aos 30′, substitui aos 60′, finaliza com acréscimos, atualiza tabela/artilharia, exporta em memória e reabre o save. Não escreve saves pessoais, não lê legado e não precisa de interface.

## Verificação

Testes em `tests/detailed-engine.test.ts`, `tests/tactics-ratings.test.ts` e `tests/game.test.ts` cobrem determinismo, JSON/retomada, decisões, cinco trocas/reentrada, fadiga/posição, IA, expulsão, momentum/eventos, notas/MVP, consistência final, save/retomada e efeitos agregados de estilos. Os testes v1 e hashes históricos permanecem como regressão. Execução final aprovada: 44 testes unitários em `npm run check`, tipagem e build; smoke do HTML e seis testes reais Edge da interface existente também passaram. A demonstração pública completou os dez jogos e round-trip de save detalhado. A primeira execução encontrou -0/0 no momentum após JSON e o build encontrou um campo tático com tipo amplo; ambos corrigidos antes da execução final. Avisos não bloqueantes de comentários do Zod e bundle principal permanecem. Resultados também registrados em `docs/mvp-local.md`.
