# Calendário e competições — calendar-1

## Escopo e compatibilidade

Incremento autorizado em 16/12/2026, base `61b2e50`. Novas carreiras React usam `createCalendarCareer`, contrato separado `CalendarCareer` (schema4, `calendar-1`), economia `calendar-ledger-1` e futebol `attributes-1`. Saves v1/mvp-1, v2 e v3/multi-club-1 conservam matemática, identidades, regras de descanso e economia anteriores, sem migração silenciosa ou cobrança retroativa. Não há migração pública de uma carreira antiga para calendário.

`calendarCareerView`/`calendarDetailedView` são projeções de leitura para componentes existentes; nunca são exportadas nem passadas aos redutores v3. `save.ts` despacha pelo envelope correto. Origem e dados carregados não são modificados pela carreira.

## Contratos e autoridade

- `CalendarCareer`: origem, seed, ano/data atual/janela da temporada, fixtures datadas, estados de competição, resultados, energia/estatísticas, disciplina por torneio, treinadores/managerStates, evolução, gestão, eventos reconhecidos e transições.
- `CalendarMatchday`: sessão DetailedRound com data, reutilizando passos, timer, comandos e RNG do motor individual. Commit verifica data/fingerprint e reexecuta partidas/decisões antes de fechar atomicamente todos os jogos da data.
- `CalendarTransition`: addManager, advanceDay, matchday com decisões/atores/minutos, lineup, tactics, focus, transfer, capacity e ack. A ordem define sequência inclusive entre operações do mesmo dia.
- Domínio aceita até quatro treinadores com IDs/clubes distintos antes da primeira operação; comandos exigem managerId/clubId. UI continua solo, sem rede, lobby ou autenticação LAN.
- Identidade nova: `s2027/bra:liga/r01:bra:a:bra:b` ou `s2027/bra:copa/cup1-t1-l1:bra:a:bra:b`. Saves antigos não são reidentificados. FixtureId nas decisões v4 admite até512 caracteres, não o limite200 de fixtures dos codecs antigos.

## Dias, eventos e descanso

Datas são dias civis gregorianos `YYYY-MM-DD`, com aritmética UTC explícita sem relógio do computador. Janela atual deve ficar no mesmo ano civil. Defaults: 1/janeiro–31/dezembro, pré-temporada até13/janeiro e transferências em janeiro/julho; opções ficam preservadas na origem. Pré-temporada é marco de agenda, não um motor separado de amistosos.

`advanceDay` é puro e, quando bem-sucedido, aplica exatamente um dia de recuperação/treino e avança uma data. Jogo humano pendente ou evento exigindo decisão impede saltar. `resolveCalendarAIDate` fecha os jogos apenas da IA na data atual sem avançar a data; gera transição matchday própria. `advanceUntilNextPause` e o tick visual usam esse fechamento antes do avanço diário, inclusive para a última data da IA, sem inventar dia posterior ao fim. Chamar advanceDay diretamente na data final pendente da IA recusa a operação: o chamador deve fechar a data antes, e nenhuma passagem de dia ocorre após o término. O avanço automático para em jogo humano, decisão ou todos os torneios completos. Não espera dezembro se todas as competições acabaram.

Recuperação usa `recoverPlayerEnergy` por um dia real. Não chama `prepareNextRound` nem soma três dias por jogo. Treino diário usa um sétimo do delta neutro zero-minuto de `developPlayer`; partida soma somente delta com minutos/nota reais MENOS delta zero-minuto do mesmo contexto. Isso evita duplicar treino-base/declínio por partida. Arredondamento a seis casas, atributos1..99 e foco do treinador preservados. Não há aniversário, aposentadoria ou newgens.

`calendarEvents` deriva partidas, início/fim da pré-temporada, abertura/fechamento de janelas, previsões mensais de folha e eventos personalizados. Eventos customizados com requiresDecision param o avanço e exigem ack autorizado uma vez. Folha prevista aparece no fim do mês; o encerramento antecipado da temporada pode antecipar o débito final. Agenda derivada não é outra autoridade persistida.

## Competições configuradas pelos dados

O motor não inventa torneios por país/nome/clube. O pacote padrão continua uma liga. Fixture sintética automatizada fornece duas divisões e uma copa compartilhando os mesmos clubes, sem duplicar elencos.

Campos opcionais em `Competition` (além dos históricos):

- `format`: league, cup ou group-knockout; `scope`: club ou national-team.
- `schedule`: dates (lista completa) OU startDate/intervalDays. Datas válidas, crescentes, dentro da janela e quantidade exata de rodadas/pernas.
- `tieBreakers`: points, wins, goalDifference, goalsFor, clubId; ID é desempate final estável.
- `prizeByPosition`: valores inteiros por posição.
- `cup`: legs1|2, finalLegs opcional1|2, advancePrize/titlePrize opcionais.

Liga suporta turno único/returno, tier e metadados de vagas; vagas não executam acesso/rebaixamento. Copa usa sorteio Fisher–Yates seeded sobre IDs ordenados, chave fixa, folgas automáticas sem partida/receita, uma/duas pernas e final configurável. Próxima fase só nasce quando toda a fase atual terminou. Agregado não usa gol fora; empate exige disputa na última perna, sem prorrogação.

Agenda padrão: liga aos domingos a partir do primeiro domingo em/após14/janeiro; copa quartas a partir da primeira quarta em/após14/janeiro, intervalo14dias por perna. Nunca dois jogos do clube na mesma data. Reservam-se conservadoramente TODOS os participantes em cada data futura de copa, garantindo ausência de choque para qualquer vencedor. Não há remarcação automática; uma agenda flexível teoricamente possível pode ser recusada por essa política. Intervalos curtos são permitidos e produzem recuperação menor.

Sem formato explícito preserva-se a validação antiga de participantes disjuntos; compartilhar exige formato explícito. Uma liga por clube, copas adicionais permitidas. Agenda nova é validada na carga mesmo se format ficar implícito quando schedule/tieBreakers/prizeByPosition aparecem. `group-knockout` e `national-team` são preparação contratual, recusados como jogo não implementado.

## Pênaltis e disciplina

`resolveShootout` usa somente atletas jogando, com goleiro em campo. Equilibra quantidade de cobradores entre lados sem incluir banco/expulsos, ordena cobradores por atributo e ID, usa cinco cobranças com término antecipado e morte súbita. Chance provisória: clamp(0,76 × exp((cobrancaDePenalti − (0,7×defesaDePenalti +0,3×reflexo))/170),0,005,0,96), usando atributos efetivos/energia uma vez e RNG próprio. Há limite defensivo de10000 pares com erro explícito, nunca vencedor arbitrário.

`CalendarResult.shootout` guarda placar, vencedor e cobranças separados. Não soma gols/assistências aos atletas nem altera o placar/estatísticas normais. Chave e UI mostram o vencedor e pênaltis.

Disciplina autoritativa: `disciplineByCompetition[competitionId][playerId]`. Ban da liga não impede copa; só jogos do respectivo torneio cumprem uma unidade. Cartões/expulsões reais atualizam ciclo; regra provisória simples de três amarelos e vermelhos mantém parcelas aditivas. Sem tribunal ou lesão persistente. Elenco projeta elegibilidade para a próxima competição.

## Economia temporal

Ledger guarda id/date/sequence/clubId/type/amount e vínculos opcionais; dinheiro inteiro seguro. Propriedade histórica usa data+sequência, mas projeções de atributos/reputação são atuais, não rewind integral.

- Folha mensal integral uma vez por clube, independentemente do número de torneios, inclusive mês sem partidas. Cobra ao sair do último dia do mês; no último resultado de todas as competições cobra o mês final integral uma vez, sem proporcionalidade de mês parcial. ID wages:YYYY-MM:club evita duplicatas.
- Salários/preços vêm da fonte congelada e propriedade atual no fechamento; evolução não reprecifica salários assinados.
- Bilheteria por mandante/fixture usa capacidade/reputação dinâmicas e campanha anterior da liga. Copa usa fatores de campanha neutros0,5. Reputação ±0,01 pelo resultado normal, não pelo shootout.
- Liga paga prizeByPosition quando configurado; ausente usa fallback proporcional anterior por posição/reputação/tier. Copa paga advancePrize/titlePrize explícitos; bye não paga avanço.
- Compras exigem janela aberta, caixa histórico, interesse, viabilidade do vendedor, limite de folha e ator. Sem negociação bilateral entre humanos, vendas, empréstimos ou contratos completos. Capacidade tem setter técnico auditado, não obras/custos jogáveis.

## Persistência e replay

Codec v4 até32MiB UTF-8, packing lossless compartilhado. Origem valida metadados de competição com Zod e clubes/jogadores via codec clássico em mundos pequenos canônicos, sem usar o calendário antigo como autoridade. Reexecuta transições desde a origem, incluindo IA, jogos/RNG/comandos, evolução diária/partida, disciplina, transferências e ledger, e compara o estado final integral. Adulterações de resultados, energia, datas, campeões, shootout, dinheiro ou transições são recusadas. Watchlist é metadado validado, fora do fingerprint esportivo.

Replay integral é síncrono e mais custoso que v3, sem Worker/checkpoints ou orçamento certificado em hardware fraco. Limite de bytes/transições não certifica uso máximo de memória/tempo. É consistência reproduzível, não assinatura anti-cheat. Não existe save público de sessão em andamento.

## Interface e verificação

Sem redesign/CSS novo: data na barra/painel, próximo adversário/torneio/dias restantes, avanço visual diário com pausa automática, tabela de liga, chave/fases/resultados de copa, pênaltis e extrato mensal. Arquivos/escalação/compra ficam bloqueados em sessão inclusive pausada ou avanço automático. Consultas permanecem disponíveis.

Passo0 antes de editar: base61b2e50 limpa, fetch/pull fast-forward já atualizado, `npm run check`167aprovados/zero falhas/1ZIP opcional ausente e build aprovados. Verificações finais do incremento e limitações efetivamente observadas são registradas em PROGRESSO.md; não inferir conclusão a partir da existência de testes. Não houve execução/cópia de referencias/, save pessoal ou publicação automática de dados.
