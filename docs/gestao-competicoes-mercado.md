# Gestão, competições e mercado — save v3

## Atualização multi-club-1 / round-ledger-1 — 16/12/2026

Novas carreiras React têm gestão v3/atributos ativos por padrão, listas de competições e treinadores e estado econômico auditável. O código antigo descrito abaixo continua como compatibilidade dos saves anteriores, não é o fluxo padrão novo.

`management.economy` guarda `initialClubs`, `clubs` e `ledger`. Cada clube tem reputação 0..10 e stadiumCapacity 0..300000 próprios. A bilheteria lê a capacidade dinâmica antes da rodada, cobra R$30 por ingresso e usa ocupação limitada a100%: 0,35 + 0,035×reputação + 0,20×média(aproveitamento de pontos, posição relativa na tabela). Sem jogos anteriores, os dois índices são0,5. Folha por rodada é salário mensal-base do elenco atual×12/número de rodadas da competição; inclui folgas enquanto a competição está ativa. Ao concluir a última rodada, prêmio por clube é (número de clubes−posição0based)×R$100000×(1+reputação dinâmica)/tier. Após cada jogo, vitória/derrota alteram reputação ±0,01, empate mantém, limites0..10. Todos coeficientes são provisórios, não valores reais.

Transferências e lançamentos de rodada são reexecutados em ordem temporal no load, não sobre caixa/elenco finais. IDs determinísticos, montantes seguros, duplicatas e estado dinâmico divergente são rejeitados. Saldo pode ficar negativo por obrigações posteriores: isso não invalida uma compra que tinha caixa na data correta. Reputação/capacidade têm lançamentos de estado sem movimentação monetária. Setter técnico auditado de capacidade não implementa obras, custos ou expansão de estádio na UI.

Competições são ligas de pontos corridos disjuntas; sobrepor um clube em várias competições simultâneas é recusado. Até quatro treinadores são suportados pelo domínio com comandos explícitos de managerId/clubId, mas a interface permanece solo e LAN não foi implementada. Compras entre clubes humanos exigiriam negociação bilateral e são recusadas. Saves anteriores v1/v2/v3 não recebem ledger ou cobranças retroativas. Consulte ../GAME_ARCHITECTURE.md para contratos atuais e PROGRESSO.md para execução dos testes.

## Dados e competição

CompetitionsScreen recebe opcionalmente CompetitionView[] (competition, clubs, fixtures). O seletor usa somente IDs carregados; sem a lista, projeta a competição da carreira. A base atual contém uma única Liga de teste de 20 clubes, não a Série A oficial. Não foram inventadas divisões. A classificação inclui posição esportiva, P/J/V/E/D/GP/GC/SG e últimos cinco jogos. Ordenar a apresentação não modifica posição nem faixas. Líder/G4/Z4 são referências ilustrativas; regulamento, acesso e rebaixamento não são simulados.

As fichas abrem pelo nome do clube, mostram campanha/elenco e fecham com Escape, devolvendo foco ao botão. Rodadas têm seleção e anterior/próximo. Líderes usam resultados concluídos: gols clássicos e detalhados sem duplicação, assistências somente onde registradas, média das notas por partidas com nota. Histórico clássico não possui assistências/notas; não é completado artificialmente.

## Ativação e compatibilidade

A carreira continua começando clássica. Ativar gestão requer confirmação entre rodadas e também ativa detailed-1 se necessário. Não há migração automática. Exporte backup antes se quiser preservar a versão anterior. O save v3 usa o mesmo motor detailed-1, mais management: startedRound, watchlist, transfers e ratingTotals (sum/appearances por jogador). Táticas, mentalidade, estilo, formação, escalação, energia, gols, assistências e cartões permanecem nos campos detalhados existentes. Média = sum / appearances, sem inventar minutos individuais.

save.ts oferece decodeCareerSave/encodeCareerSave para versões 1, 2 e 3. O codec clássico foi movido sem alteração de regras para classicSave.ts; decodeSave/encodeSave continuam reexportados. detailedSave.ts aceita v2 sem campos novos e v3 com gestão obrigatória. Origem v1 continua congelada; snapshots de partida parcial não são arquivos públicos. Save manual entre rodadas; nada de autosave/localStorage.

## Economia provisória (não dados do Brasfoot Next)

A fonte não fornece valor, salário, caixa, contratos ou agentes livres. Esta implementação usa regras determinísticas de teste, explicitadas na tela:

- Valor = round(overall³ × max(0,45; (45 − idade)/20) / 1000) × R$10.000.
- Salário mensal de referência = max(R$1.000; round(valor/2000) × R$100).
- Caixa inicial de cada clube = 20% da soma dos valores do elenco original.
- Limite de folha = 130% da folha original; folha atual soma salários dos atletas atuais.
- Pedido do vendedor = valor × 1,25 para titular pela autoescalação, ou × 1,05 para reserva.
- Interesse do jogador: overall não superior à média do elenco comprador + 12.
- Clube só libera se ainda puder autoescalar um goleiro e dez jogadores de linha.

Esses coeficientes são provisórios, não avaliações reais nem uma economia completa. Não há cobrança periódica de salários, receitas, contratos com duração, venda pelo gestor, empréstimos, negociação de salário, IA compradora nem jogadores livres sintéticos. Caixa muda apenas pelas compras efetivamente concluídas. A folha é indicador/limite de contratação, não débito simulado por mês. Não há ofertas monetárias universais por nome de clube.

## Transferência e histórico

O gestor faz compras com oferta inteira >= pedido, dentro do caixa, respeitando folha e interesses. Há confirmação antes de efetivar. Jogador próprio não pode ser comprado. A operação registra playerId/from/to/round/amount e deriva os elencos atuais sem editar a origem. Saldo e folha dos dois clubes refletem a operação. Escalação do comprador permanece válida; contratado aparece disponível no elenco, não entra automaticamente.

A transferência vale a partir da rodada corrente ainda não jogada. Partidas anteriores validam eventos e notas contra a propriedade daquela rodada, não contra o elenco atual. O codec reexecuta o histórico e valida limites, proprietário, ordenação e montantes, além de conciliar gols/assistências/cartões e totais de notas com os resultados.

## Durante a rodada

Consulta, filtros e observação funcionam durante a partida e na pausa, se a gestão já tiver sido ativada. Só a finalização é bloqueada até concluir toda a rodada. Ativação/migração e operações de arquivo continuam bloqueadas durante sessão. A lista de observação é excluída do fingerprint esportivo; alterar esse metadado não invalida a rodada nem é perdido no commit. Elencos, transferências e táticas continuam protegidos pelo fingerprint.

## Validação

Os testes de gestão cobrem migrações, origem imutável, compra/caixa/folha, viabilidade do vendedor, histórico após mudança de clube, observação durante partida, recusas e adulteração de save. Os testes de navegador incluem navegação/teclado/375px, ativação, filtros, bloqueio durante pausa, finalização e recarga v3. Consulte PROGRESSO.md para os resultados efetivamente executados e pendências da entrega; existência de teste não significa execução aprovada.
