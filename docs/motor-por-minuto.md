# Motor por minuto — incremento 1

## Escopo aprovado

Em 15/12/2026, foi autorizado extrair a simulação existente em transições minuto a minuto com estado de RNG serializável. Não inclui interface ao vivo, comandos de substituição/tática durante a partida, fadiga, lesões, disciplina, economia ou mudança de probabilidades.

## Contrato de domínio

Em `src/domain/game.ts`:

- `startMatch(...)` valida as escalações como antes e captura um `MatchState` no minuto 0.
- `advanceMatchMinute(state)` executa mandante e visitante do próximo minuto, retornando um novo snapshot sem alterar a entrada.
- `simulateMatch(...)` mantém sua assinatura e retorna somente `MatchResult`, executando exatamente essas transições até o minuto 90. Rodadas e interfaces continuam usando essa função.

O contrato `MatchState` de `src/domain/types.ts` contém `stateVersion: 1`, `engineVersion: 'mvp-1'`, minuto concluído, `rngState` uint32, campo neutro, perfis das duas equipes e resultado acumulado. Os perfis capturam setores, goleiro, postura e IDs/finalização dos possíveis autores de chute. Não guardam funções, relógio, referências a jogadores ou DOM. Alterações posteriores nos clubes de origem não modificam a partida iniciada.

`randomStep(state)` em `random.ts` explicita a transição Mulberry32. O wrapper anterior `random(seed)` continua disponível, agora sobre essa transição. Cada partida guarda seu próprio estado; intercalar partidas não altera sequências.

## Semântica e precisão

O minuto indica passos completos: 0 antes do início, 45 após o primeiro tempo e 90 ao encerrar. O intervalo não consome sorteios. Tentar avançar após 90 lança erro, assim como versão incompatível, minuto fora de faixa/não inteiro ou RNG fora de uint32.

As fórmulas, coeficientes e ordem dos sorteios foram preservados. O xG parcial não é arredondado a cada minuto; o arredondamento a duas casas ocorre apenas no passo 90, como no motor anterior. Arredondar antes quebraria a compatibilidade numérica dos resultados e saves.

A transição copia resultado, estatísticas e array de eventos; perfis e eventos históricos são compartilhados e devem ser tratados como somente leitura. Os campos superiores/perfis têm contratos readonly em TypeScript; isso não é congelamento profundo em runtime. Os testes congelam recursivamente a entrada para demonstrar que a transição não a modifica.

## Pausa e retomada internas

```ts
let state = startMatch(home, away, homeLineup, awayLineup, 'balanced', 'balanced', seed);
while (state.minute < 45) state = advanceMatchMinute(state);
const snapshotJson = JSON.stringify(state);
// Em outra execução do mesmo motor, usando apenas snapshot gerado internamente:
let resumed: MatchState = JSON.parse(snapshotJson);
while (resumed.minute < 90) resumed = advanceMatchMinute(resumed);
const result = resumed.result;
```

Esse JSON é um snapshot técnico interno e confiável, não um novo formato público de save. Não foi criado importador de snapshots arbitrários de usuários: a checagem de versão/minuto/RNG não substitui schema e validação integral de dados externos. Antes de expor importação de partida em andamento será necessário validar o snapshot completo e integrá-lo ao contrato versionado de carreira.

## Compatibilidade

`Career`, `MatchResult`, `encodeSave` e `decodeSave` não mudaram. `schemaVersion: 1` e `engineVersion: 'mvp-1'` permanecem. A carreira ainda salva entre rodadas; não passa a aceitar partida em andamento. Não foi usado save pessoal nem executado código legado. ZIP, banco e relatório de origem não foram regenerados.

Antes de editar o motor foram capturados hashes SHA-256 de 90 confrontos (5 seeds uint32, 9 pares de posturas, com e sem campo neutro) e dos saves das duas primeiras rodadas da carreira seed 12345. `tests/helpers/engine-baseline.ts` mantém os cenários e `tests/match.test.ts` fixa os hashes como oráculo de regressão. Isso impede comparar apenas duas variantes do código novo e chamar essa comparação de prova do comportamento anterior.

## Testes do incremento

Seis testes novos cobrem regressão de resultados/saves, sequência RNG com oráculo independente, pausa/JSON/retomada nos minutos 0, 1, 44, 45, 89 e 90, equivalência com execução rápida, imutabilidade, partidas intercaladas, isolamento das entradas e limites de término. Somados aos 12 anteriores: 18 testes de domínio/importação.

A validação completa inclui build React, regeneração/smoke do HTML e os quatro fluxos Playwright de temporada/save/teclado/mobile em desenvolvimento e produção. Os resultados efetivamente obtidos ficam registrados em `docs/mvp-local.md`.

## Limites e próxima proposta

Na extração inicial não havia acompanhamento ao vivo. O pedido posterior de frontend retrô integrou a rodada acompanhada ao React, com pausa e mini-placar persistente entre abas; veja `frontend-retro90s.md`. Ainda não há persistência pública de partida em andamento. Este incremento prepara essa integração sem alegar que ela já existe. Proposta seguinte, sujeita à aprovação: apresentação mínima da partida por minuto com pausar/continuar e finalizar rapidamente, sem novos fatores esportivos. Critérios: mesmos eventos/resultados com mesmas entradas e semente, nenhum consumo de RNG por apresentação, avanço da rodada apenas uma vez e regressões das duas interfaces verdes.
