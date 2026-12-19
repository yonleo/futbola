# GAME_ARCHITECTURE — referência técnica do jogo atual

> **Incremento validado localmente —18/12/2026:** `ux-stadium-setpieces-1`, base `eca411f`; implementação publicada no commit `655b946dc6dd620d10919c5da57a5c3710ca7ac7`, com push confirmado na branch de trabalho e na main, integrada por fast-forward sem conflitos. Fechamento documental posterior sem mudanças no runtime. Marco1 fechado antes da UI: check428casos/426PASS/0falhas/2ZIPs opcionais ignorados, tipagem/build aprovados. Marco2 implementado em §12, Edge final43/43dev e43/43produção aprovados. Check completo final428casos/426PASS/0falhas/2ZIPs opcionais ignorados994,16s, tipagem/build aprovados após reparar somente a data da fixture ZIP de teste. Os dois marcos estão concluídos, com runtime idêntico ao validado no Edge. Novas carreiras React usam a marca inclusiva; saves anteriores não migram. Contratos, fórmulas provisórias e limites em §10.12; evidências efetivas em PROGRESSO.md. Registros de publicação abaixo pertencem à base anterior.

> **Reparo validado localmente em18/12/2026:** os helpers de competição foram implementados e os19erros de TypeScript eliminados. Check final pós-reparos aprovado407casos/405PASS/0falhas/2ZIPs externos opcionais ignorados, tipagem/build aprovados; Edge completo39/39desenvolvimento e39/39produção,24/24focados de competição/replay e smoke HTML1/1PASS. Fontes de runtime inalteradas durante a validação. Importação modular (Etapa A) mantém validação histórica; formatos globais são adaptados/provisórios (§10.10), universo mundial completo não certificado e calibração/performance permanece parcial (§10.11). Implementação `1f7df7c` publicada em18/12/2026. Integração fast-forward e push de `main` concluídos, sem conflitos ou reescrita de histórico: `origin/main` e `origin/feat/atributos-energia-evolucao` confirmadas por consulta remota no commit `0b19a2da145f8277e9e74ec69799057de1053fce`, que inclui o registro documental da publicação. Resultados reais e limitações preservados.

> **Revisão validada:** 18/12/2026. **Base anterior ao incremento:** `db2de2c`, branch `feat/atributos-energia-evolucao`. Base local `living-club-1` validada: reputação, estrelas, comercial e diretoria. Mercado `market-contracts-1` e grade/carreira `manager-career-1` validados localmente (§10.7–10.8). Incremento atual `staff-injuries-1` implementa staff/saúde/pausa médica (§10.9), validado localmente em18/12/2026. Check pós-reparo350casos/349PASS/0falhas/1ZIP opcional ignorado e tipagem/build aprovados; Edge completo32/32dev e32/32produção, focados26/26 e smoke HTML1/1PASS. Estes incrementos integram a publicação autorizada em18/12/2026; os registros de validação anteriores são históricos. Resultados e limites atuais em PROGRESSO.md. A base identifica o ponto de partida, não o HEAD posterior à implementação.
>
> **Público:** pessoas e IAs que precisam compreender o jogo para analisar, discutir e propor mudanças. Este arquivo descreve o código existente; não autoriza implementar propostas. As regras de trabalho e publicação estão em [CLAUDE.md](CLAUDE.md).
>
> **Como manter:** conferir as seções afetadas contra o código em cada incremento, atualizar data/base, contratos, relações, estado de implementação, limites e verificações. Não apresentar um plano como sistema pronto. A manutenção é parte do trabalho, não uma automação instalada.

## Sumário

1. [Visão e leitura correta](#1-visão-e-leitura-correta)
2. [Stack, execução e distribuição](#2-stack-execução-e-distribuição)
3. [Mapa do repositório e camadas](#3-mapa-do-repositório-e-camadas)
4. [Contratos, identidades e modelos versionados](#4-contratos-identidades-e-modelos-versionados)
5. [Dados de origem e importação](#5-dados-de-origem-e-importação)
6. [Jogadores e atributos](#6-jogadores-e-atributos)
7. [Motores e lógica de futebol](#7-motores-e-lógica-de-futebol)
8. [Energia e desenvolvimento](#8-energia-e-desenvolvimento)
9. [Carreira, calendário e fechamento de rodada](#9-carreira-calendário-e-fechamento-de-rodada)
10. [Gestão, mercado e finanças](#10-gestão-mercado-e-finanças)
11. [Persistência e validação](#11-persistência-e-validação)
12. [Interface e controlador](#12-interface-e-controlador)
13. [Fluxos integrados](#13-fluxos-integrados)
14. [Testes e evidências](#14-testes-e-evidências)
15. [Estado atual, limites e planejamento](#15-estado-atual-limites-e-planejamento)
16. [Extensão segura e manutenção](#16-extensão-segura-e-manutenção)
17. [Índice de referências](#17-índice-de-referências)

## 1. Visão e leitura correta

O jogo local de gerenciamento permite escolher clube, escalar/taticar, acompanhar partidas, consultar competições/mercado e exportar/importar a carreira. **Novas carreiras React usam `createCalendarCareer`, regras `ux-stadium-setpieces-1`, `attributes-1`, arquitetura `calendar-1`, economia `calendar-ledger-1` e save v4.** Saves anteriores conservam seus próprios modelos, sem migração, renomeação de IDs ou cobrança retroativa.

O pacote padrão é uma Liga de teste de vinte clubes/648 jogadores, temporada2027,38rodadas/380jogos; seleção por nível da fonte, não composição oficial da SérieA. Dados são adaptados/sintéticos, não avaliações oficiais. Pacotes podem configurar ligas e copas compartilhando clubes no calendário v4, com uma liga por clube e sem jogos do mesmo clube na mesma data. O pacote padrão não ganha uma copa automaticamente.

### 1.1 Convenções e autoridade

- **Implementado:** existe caminho produtivo e contrato; não significa calibração definitiva.
- **Parcial/provisório:** há código utilizável com limites explícitos.
- **Planejado:** requisito sem recurso jogável correspondente.
- **Histórico:** marco anterior, não execução atual.

Este documento descreve o código atual; documentos específicos podem preservar marcos históricos. `CLAUDE.md` rege trabalho/publicação. Configuração de competição, motor de partida e formato de save são eixos distintos. Não deduzir LAN, copa ou promoção automática só por existirem arrays/campos preparados.

### 1.2 Limites de produto

A interface permanece **solo**. Domínio aceita até quatro treinadores e valida autoridade explícita, mas não há servidor, transporte de rede, lobby, Hamachi integrado, autenticação remota ou sincronização entre máquinas. Calendário v4 permite temporadas consecutivas e acesso/rebaixamento entre divisões compatíveis; mercado contratual de atletas/vendas/empréstimos é a extensão explícita §10.7; módulos comerciais limitam-se a §10.6. Carreira profissional e grade novas limitam-se à marca manager-career-1 (§10.8). Copas são jogáveis quando configuradas nos dados; global-competitions-1 acrescenta grupos/mata-mata, fase de liga36 e seleções IA com formatos adaptados ao universo carregado (§10.10), ainda com parâmetros provisórios. Campo2D representa slots/estado, não física contínua. Sem backend, conta ou autosave. Reputação/estrelas/comercial/diretoria estão implementados na extensão explícita living-club-1 (§10.6), não nos saves anteriores.

## 2. Stack, execução e distribuição

Fontes: [package.json](package.json), [tsconfig.json](tsconfig.json), [vite.config.ts](vite.config.ts), [playwright.config.ts](playwright.config.ts), [index.html](index.html).

| Área | Tecnologia e papel real |
|---|---|
| Regras e estado | TypeScript estrito, alvo ES2022; módulos locais em `src/domain/` |
| Interface principal | React/React DOM, TSX, CSS próprio; `src/main.tsx` monta `App` em `StrictMode` |
| Desenvolvimento/build | Vite; TypeScript faz verificação sem emitir antes do build |
| Validação de entrada | Zod nos pacotes externos/manifesto e codecs de save |
| Testes de domínio | `tsx --test tests/*.test.ts`, executor nativo do Node |
| Navegador | Playwright, Edge instalado (`channel: 'msedge'`), uma worker |
| Importação offline | Node/CommonJS, JSZip, TOML e parser CSV próprio |
| Alternativa autossuficiente | esbuild gera IIFE de `src/standalone.ts` dentro de HTML com CSS/licença |

As versões declaradas incluem React `^19.2.0`, Zod `^4.6.7`, TypeScript `~5.9.3` e Vite `^6.4.0`. São **faixas do manifest**; as versões resolvidas reproduzíveis estão em [package-lock.json](package-lock.json). O número `0.1.0` do pacote não identifica sozinho as versões do motor ou dos saves.

### 2.1 Entradas de execução

- `index.html` → [src/main.tsx](src/main.tsx) → [src/App.tsx](src/App.tsx): aplicação React principal.
- [src/standalone.ts](src/standalone.ts) → [scripts/build-standalone.cjs](scripts/build-standalone.cjs) → `Jogar-Brasfoot.html`: alternativa mínima, **somente carreira clássica/save v1**. Não é o build React e não inclui central detalhada/mercado/atributos.
- [scripts/demo-detailed.ts](scripts/demo-detailed.ts): demonstra a API de domínio detalhada sem React.
- [scripts/experiment-attributes.ts](scripts/experiment-attributes.ts): experimento sintético determinístico, não um modo do jogo.

### 2.2 Pré-requisito que um clone não fornece

O React não importa mais dataset no bundle. [src/data/loadPackages.ts](src/data/loadPackages.ts) carrega `./dados/manifest.json` e os JSON locais listados, servidos de `public/dados/`. Estes arquivos gerados continuam ignorados. Sem pacotes, o app apresenta erro/retry, não um banco fictício. O bundle React não incorpora o JSON histórico; o projeto ainda o exige para tipar o standalone e executar testes antigos/HTML mínimo, que usam `src/data/brazil-mvp.json` local para preservar hashes/compatibilidade. Seguir [docs/dados-locais.md](docs/dados-locais.md). Não há download de dados da internet.

O dev server e o preview usam loopback `127.0.0.1`. Vite configura `base: './'`. A aplicação não depende de API remota para processar partidas/carreira; dependências precisam ser instaladas antes. Não há infraestrutura de implantação/backend nesta árvore versionada nem pipeline `.github/` nesta base.

### 2.3 Comandos existentes

| Script | O que executa |
|---|---|
| `npm run dev` | Vite em loopback |
| `npm run build` | `tsc --noEmit` e build Vite |
| `npm run preview` | Servidor local para `dist/` existente |
| `npm test` | Testes `tests/*.test.ts`; não inclui por si só browser/standalone |
| `npm run check` | Testes de domínio/importação e build |
| `npm run test:browser` | Playwright; servidor precisa ser iniciado separadamente |
| `npm run import:data` | Importador offline do ZIP; aceita caminho como argumento |
| `npm run build:standalone` | Regenera HTML mínimo |
| `npm run test:standalone` | Regenera HTML e roda smoke em DOM simulado |

Vite ignora test-results*/playwright-report no watcher para os HTML de traces não dispararem recargas da aplicação durante testes.

Playwright usa `BRASFOOT_TEST_URL` ou `http://127.0.0.1:5173`, não possui `webServer` de inicialização automática. O teste específico da fonte externa aceita `BRASFOOT_SOURCE_ZIP`; sem ZIP, só esse teste é explicitamente ignorado, não todos os testes dependentes de dataset.

## 3. Mapa do repositório e camadas

```text
raiz
├─ src/
│  ├─ main.tsx / App.tsx             entrada e composição React
│  ├─ hooks/useCareerController.ts   coordenação de carreira e sessões em memória
│  ├─ domain/                       regras, motores, contratos, projeções, codecs
│  ├─ screens/                      telas navegáveis
│  ├─ components/                   componentes compartilhados
│  │  ├─ layout/                    moldura, navegação, tabelas e painéis
│  │  └─ detailed/                  central detalhada e ficha de atributos
│  ├─ styles/                       retro90s.css e market.css
│  ├─ style.css                     entrada CSS React
│  ├─ standalone.ts / standalone.css alternativa mínima
│  └─ data/                         loadPackages.ts (I/O); baseline JSON local histórico
├─ scripts/                         importação, HTML, demo e experimento
├─ tests/                           testes de domínio/importação/integração
│  ├─ browser/                      cenários reais Playwright
│  └─ helpers/engine-baseline.ts     hashes de compatibilidade clássica
├─ docs/                            contratos, marcos, requisitos e relatórios
├─ public/dados/                    LICENSE.txt; manifest.json e pacotes gerados ignorados
├─ CLAUDE.md / PROGRESSO.md          instruções e histórico de trabalho
└─ GAME_ARCHITECTURE.md             mapa técnico transversal atual
```

`referencias/`, quando presente localmente, é material externo ignorado e **não** dependência de runtime. Não executar código legado ou incorporar CSS/regras só por estarem disponíveis. `node_modules/`, `dist/`, HTML gerado, relatórios/capturas de teste, dataset/relatório importados e saves não são fontes versionadas.

### 3.1 Responsabilidades do domínio

| Módulo em `src/domain/` | Responsabilidade |
|---|---|
| [types.ts](src/domain/types.ts) | Dataset legado/ModernDataset, Competition, HumanManager, jogador/clube e carreira clássica |
| [dataset.ts](src/domain/dataset.ts) | Zod de manifesto/pacotes, limites, vínculos e merge sem conflitos |
| [architecture.ts](src/domain/architecture.ts) | Competições/calendário moderno, treinadores, autoridade e estados individuais |
| [economy.ts](src/domain/economy.ts) | Estado dinâmico, ledger auditável, bilheteria/folha/prêmios e replay puro |
| [modernSave.ts](src/domain/modernSave.ts) | Origem moderna, contratos e validação por replay temporal |
| [calendarTypes.ts](src/domain/calendarTypes.ts), [calendar.ts](src/domain/calendar.ts) | Contrato v4, dias, eventos, sessões, disciplina, gestão e transições |
| [competitionTypes.ts](src/domain/competitionTypes.ts), [competitions.ts](src/domain/competitions.ts), [dates.ts](src/domain/dates.ts) | Agenda civil, ligas, chaveamento, agregado e shootout |
| [calendarEconomy.ts](src/domain/calendarEconomy.ts), [calendarSave.ts](src/domain/calendarSave.ts), [calendarView.ts](src/domain/calendarView.ts) | Ledger mensal, replay integral e projeções de leitura |
| [game.ts](src/domain/game.ts) | Motor clássico, seleção/força setorial, carreira clássica, calendário e tabela |
| [random.ts](src/domain/random.ts) | Hash e passo explícito do gerador pseudoaleatório |
| [round.ts](src/domain/round.ts) | Sessão de rodada clássica, avanço e commit atômico |
| [detailedTypes.ts](src/domain/detailedTypes.ts) | Estado detalhado, eventos, ações, decisões, resultados e carreira |
| [formations.ts](src/domain/formations.ts), [managers.ts](src/domain/managers.ts), [managerCareer.ts](src/domain/managerCareer.ts) | Grade/autoescalação ótima, perfis/afinidade e ciclo profissional v4 opt-in |
| [tactics.ts](src/domain/tactics.ts) | Formações, mentalidades, estilos, escalação/adequação e forças do modelo anterior |
| [legacyMatchEngine.ts](src/domain/legacyMatchEngine.ts) | Algoritmo detalhado anterior preservado por compatibilidade |
| [matchEngine.ts](src/domain/matchEngine.ts) | API pública detalhada, despacho por modelo e algoritmo causal `events-1` |
| [attributeMatchEngine.ts](src/domain/attributeMatchEngine.ts) | Algoritmo `attributes-1` por atributos individuais, padrão novo e ativação explícita no antigo |
| [matchBalance.ts](src/domain/matchBalance.ts) | Parâmetros/modificadores provisórios dos motores causais |
| [ratings.ts](src/domain/ratings.ts) | Notas por ações e seleção do MVP |
| [attributes.ts](src/domain/attributes.ts) | 18 atributos, geração, pesos posicionais e overall derivado |
| [energy.ts](src/domain/energy.ts) | Atributos efetivos, consumo por tempo/ação e recuperação do modelo novo |
| [development.ts](src/domain/development.ts) | Evolução/declínio e focos de treino |
| [roundSimulator.ts](src/domain/roundSimulator.ts) | Migração, ativação, rodada detalhada, disciplina, recuperação e desenvolvimento |
| [management.ts](src/domain/management.ts) | Gestão v3, compras, observação, economia e projeção de elencos |
| [careerView.ts](src/domain/careerView.ts) | Visões derivadas de competição, clube, forma e líderes |
| [liveStandings.ts](src/domain/liveStandings.ts) | Tabela projetada durante rodada, sem gravar resultados parciais |
| [save.ts](src/domain/save.ts) | Fachada de save da aplicação e despacho de versão |
| [classicSave.ts](src/domain/classicSave.ts) | Codec e validação v1 clássicos |
| [detailedSave.ts](src/domain/detailedSave.ts) | Codec v2/v3, validação relacional e transporte compacto de eventos |

### 3.2 Direção de dependências

A interface envia comandos ao controlador; este chama o domínio e publica novos estados. Motores não importam React/DOM. O navegador/Node fornece a execução, não a regra de futebol. Persistência usa os contratos do domínio e valida coerência antes de substituir a carreira.

Separação é conceitual e por módulos, não um sistema de plugins ou microserviços. Há dependências deliberadas entre `roundSimulator`, gestão, projeção de jogadores e codecs; uma alteração de contrato raramente termina em apenas um arquivo. As seções de fluxos e extensão explicitam esses acoplamentos.

## 4. Contratos, identidades e modelos versionados

### 4.1 Base, competição e treinador

[types.ts](src/domain/types.ts) conserva `Dataset` schema1 e `Career` mvp-1 para compatibilidade; o contrato externo novo é `ModernDataset` schema2, namespace, source/provenance, `competitions: Competition[]` e clubes. `Competition` possui `id,name,tier,promotionSlots,relegationSlots,clubIds,season,selection,doubleRound`, mais format/scope/schedule/tieBreakers/prizeByPosition/cup opcionais. Fixture moderno tem `competitionId`; no tipo legado esse campo é opcional para aceitar saves antigos.

`HumanManager={id,name,clubId}` mantém clubId string não nulo em v3. Somente v4 usa `CalendarHumanManager` com clubId string ou null; projeções de clube retornam null no desemprego, nunca um clube fictício. `employedManagers` adapta exclusivamente os humanos empregados às sessões históricas. A carreira moderna exige1..4treinadores com IDs/clubes distintos e `managerStates[id]={lineup,tactics,trainingFocus}`. O treinador solo inicial se chama Treinador solo. Arrays modernos são autoritativos; `origin.managedClubId`, `origin.competition` e campos táticos singulares são compatibilidade/histórico, não autorização para comandar outro clube.

`Player` mantém identidade, clubId, posição GK/CB/FB/MF/FW, lado,idade,país,potencial,sourceStarter,traits,overall,cinco atributos históricos e camada individual opcional. `Club` do pacote tem reputação/capacidade iniciais. Estado dinâmico fica separado em `management.economy.clubs[id]` e é projetado por `currentClubs`.

### 4.2 Carreira moderna e compatibilidade

[detailedTypes.ts](src/domain/detailedTypes.ts) define `ModernCareer` como especialização do contrato detalhado: `architectureVersion:'multi-club-1'`, schema3, attributes-1, competitions/humanManagers/managerStates obrigatórios e economia discriminada. Metadados externos (`datasetSource`,namespace,provenance) acompanham a origem. `origin` continua um snapshot próprio da base e do calendário; origem moderna contém arrays e fixtures vinculados, validada por `decodeModernOrigin`, não fingida como uma única liga clássica.

[roundSimulator.ts](src/domain/roundSimulator.ts) expõe `createModernCareer(dataset,clubId,seed,name?)`. A API clássica `createCareer` permanece para saves/testes/HTML antigos. `isModernCareer` distingue o novo contrato; não testar só schema3, pois gestão anterior também usava3 sem finanças recorrentes.

| Caminho | Modelo e contrato | Persistência/comportamento |
|---|---|---|
| Nova carreira React | attributes-1 + calendar-1 + calendar-ledger-1 | v4, agenda real e competições genéricas |
| Carreira moderna anterior/API explícita | attributes-1 + multi-club-1 + round-ledger-1 | v3, ligas disjuntas e economia de rodada preservadas |
| Carreira clássica importada/HTML | mvp-1 | v1, IDs/resultados mantidos |
| Detalhado anterior sem marca | legacy | v2/v3 antigos, matemática preservada |
| Ativação manual em save antigo | events-1; atributos opcional explícito | v2/v3 antigo sem ledger novo |
| Gestão antiga | qualquer modelo detalhado compatível | v3 sem cobranças retroativas |

Não há downgrade automático ou migração silenciosa de arquivo antigo. `engineVersion`, `simulationModel`, `schemaVersion`, `stateVersion`, `architectureVersion` e modelo econômico têm responsabilidades próprias. Marcador moderno retirado de um save com campos novos é rejeitado, não descartado silenciosamente como legacy.

`CalendarCareer` é um contrato separado (não estende DetailedCareer): schema4, calendar-1, attributes-1, origem com clubes/competições/seed/opções/gestores, datas da temporada, fixtures e estados das competições, resultados, energia/estatísticas de jogadores, disciplina por torneio, managerStates, evolução, ledger e transições. `addCalendarManager` prepara até quatro participantes antes da primeira operação; a UI cria um. Fonte e IDs antigos não são reemitidos.

### 4.3 Snapshots, resultados e confiança

`DetailedMatch` tem RNG,minuto/fim,status,times/jogadores vivos,decisões,posse e resultado. `LivePlayer` tem status banco/jogando/substituído/expulso,slot,energia,entrada/saída,ações e nota. `MatchCommand` muda tática ou substitui IDs. `DetailedRound` moderno contém humanManagers; `RoundDecision` exige managerId/clubId no caminho moderno, além de fixtureId/comando. A API antiga sem ator permanece somente para rodada legacy.

`DetailedResult` conserva modelo/contexto da competição,gols,estatísticas,eventos,momentum,notas/MVP, não snapshot integral das ações/energia de cada atleta. `PlayerCareerRecord` mantém energia,artilharia,cartões,suspensão/ciclo. Histórico de atributos completo não é armazenado. IDs não são reemitidos após compra; clubId atual é replay da propriedade.

[architecture.ts](src/domain/architecture.ts) valida competição/participantes, até4treinadores e autoridade. `requireManager` recusa managerId/clubId incompatíveis; `setManagerLineup`, `setManagerTactics`, `setManagerTrainingFocus` alteram apenas o estado daquele treinador. `addHumanManager` só prepara participantes antes da primeira operação/rodada, não é lobby/rede.

## 5. Dados de origem e importação

### 5.1 Pacotes externos e carregamento

[dataset.ts](src/domain/dataset.ts) é puro: `validatePackageManifest`, `validateDataPackage`, `mergeDataPackages`, Zod e `DataPackageError`. [loadPackages.ts](src/data/loadPackages.ts) concentra fetch/stream/AbortSignal fora do domínio. App mostra estado de carregamento, erro amigável e Tentar novamente; carga é **all-or-nothing**: um pacote ruim/conflito impede o conjunto inteiro, sem esconder liga ou sobrescrever registro.

Manifesto `public/dados/manifest.json` conserva `{version:1,packages:[{id,namespace,path,name}]}` e aceita country/region/clubCount/playerCount/competitionCount/divisions/sizeBytes opcionais no catálogo. Caminhos são JSON relativos à pasta dados, sem URL externa/traversal/query/fragmento/backslash/encoding. Fetch recusa redirects; erros HTTP/UTF8/JSON/tamanho/cancelamento são tratados. Startup React usa AbortController no cleanup de StrictMode. Cancelamento de uma carga anterior não é defeito de banco.

`loadPackageCatalog` lê somente o índice; `loadSelectedPackages` baixa/valida/mescla exclusivamente IDs escolhidos, all-or-nothing. Wrappers loadDataPackages/loadLocalPackages conservam carga de todos. App com um pacote carrega automaticamente; múltiplos oferecem presets e seleção explícita antes de escolher clube. Controller aceita dataset ausente somente para permitir importação de save autocontido, sem criar carreira vazia. Retry/cancelamento preservam seleção anterior até sucesso.

Cada pacote schema2 contém namespace,source (`name,version,importedAt,selectedClubCount,selectedPlayerCount`,sha256/license opcionais),competitions e clubes. Merge preserva fontes em provenance, não consulta serviços externos. Edição dos JSON muda futuras carreiras após recarga, não dados de carreira já criada/importada.

IDs seguem namespace da origem: clube `bra:corinthians`, jogador `bra:corinthians:slug-hash-ocorrencia`, competição `bra:liga-de-teste`. Namespaces customizados precisam ser próprios (ex.: `custom-meu-pacote`), não reutilizar bra para outro pacote conflitante. Slugs e sufixos determinísticos tratam homônimos; identidade não deve ser editada casualmente depois de distribuir o banco. IDs são strings estáveis, nomes são apresentação. Namespace sozinho não torna colisão impossível: manifesto/merge recusam namespaces/IDs repetidos, inclusive entre tipos de entidade; não adotam first-wins.

Validação inclui campos/faixas, IDs seguros/únicos, player.clubId, namespaces, mínimo1GK+10linha, contagens e participantes existentes/únicos. Sem metadados novos preserva-se participação disjunta; formatos explícitos permitem uma liga e copas por clube. Agenda nova é validada também com formato implícito quando há schedule/tieBreakers/prizeByPosition. Tetos atualizados no marco modular:64clubes por competição,160competições,64pacotes,2048clubes/100mil atletas,manifesto256KiB,pacote24MiB,total96MiB. Limite de save continua32MiB e não garante que todo banco global caiba em qualquer carreira futura. Datas conflitantes são recusadas, não remarcadas silenciosamente. Clubes ímpares usam folgas sem jogos falsos.

### 5.2 Importador real e preservação do baseline

[scripts/import-data.cjs](scripts/import-data.cjs) lê o ZIP viaJSZip/TOML/parserCSV próprio, sem executar conteúdo. Formato observado: manifest.toml,leagues/bra.toml,clubs/bra/*/club.toml,squad.csv,crest.png opcional. CSV exige `name,position,side,age,country,potential,starter,star,world_class,trait1,trait2`; normaliza idade16..45 com aviso e valida posições/campos. Fonte não é inventada nem substituída por um formato externo presumido.

O modo clássico conserva recorte20clubes brasileiros de maiorlevel e adapta IDs. O novo modo --global lê países configurados em leagues/*.toml e emite um pacote por país com divisões disjuntas por sourceLevel/ID, flags reais star/world_class e catálogo enriquecido; --only restringe países. Formatos complexos de origem são adaptados explicitamente para ligas de teste no marco A, com metadados originais e omissões em relatório, sem alegar regulamento oficial. Execução real gerou48pacotes/1301clubes/36853jogadores/74divisões,22.246.894bytes normalizados; [relatório técnico](docs/global-import-report.md) registra metadados originais, adaptações e omissões. JSONs locais permanecem ignorados; somente LICENSE.txt é rastreado em public/dados. A gravação valida o conjunto antes de escrever, mas não oferece rollback transacional em falha de disco. O importador gera `public/dados/bra.json` e atualiza o índice, além de relatório local/licença conforme modo. Caminho `--from-local src/data/brazil-mvp.json` transforma explicitamente o dataset histórico sem modificar o original; usado para provisionamento local desta tarefa. O baseline antigo continua para testes de hashes/HTML clássico, não é importado pelo App. Nenhum dado gerado deve ser staged/publicado automaticamente.

A força histórica sintética permanece aproximadamente:

```text
overall = clamp(round(42 + level×1,65 + hashVariation[-4..4]
                      + (starter?2:-1) + (star?4:0) + (world_class?4:0)),35,92)
```

Cinco atributos históricos derivam de posição/traits/hash; potencial não vira força inicial. Os18 novos são gerados no domínio. Novo ID pode mudar a seed/perfil de futuras carreiras; não se promete resultado idêntico entre banco reidentificado e baseline clássico. Saves anteriores nunca são reidentificados.

### 5.3 Direitos e artefatos

Dataset externo/manifesto e relatório são gerados ignorados; `public/dados/LICENSE.txt` é versionado. Dados da fonte são declarados CC BY-SA4.0, marcas/escudos pertencem a titulares. Proveniência não é assinatura anti-cheat. Não incluir ZIP,saves pessoais,credenciais,build/dependências na publicação. Guia: [docs/dados-locais.md](docs/dados-locais.md).

## 6. Jogadores e atributos

### 6.1 Posição, lado e características

As únicas posições da fonte/`Position` são `GK`, `CB`, `FB`, `MF`, `FW`. A camada nova aceita aliases de avaliação como VOL/DM e PON/WG/EXT; isso não cria posição de origem, função treinada ou habilidade adquirida por improvisação.

`side`, país e nome são metadados; não presumir bônus esportivo por nacionalidade/nome. Traits reconhecidos no banco local: `crossing`, `dribbling`, `finishing`, `heading`, `marking`, `pace`, `passing`, `penalty-saving`, `playmaking`, `positioning`, `reflexes`, `rushing-out`, `stamina`, `tackling`. Os usos concretos dependem do modelo: geração da ficha nova usa traits, mas não significa aplicar um segundo bônus universal em cada lance.

### 6.2 Duas representações preservadas

`Player.attributes` mantém cinco valores históricos: `passing`, `finishing`, `defending`, `goalkeeping`, `stamina`. Os motores antigos dependem deles e do overall histórico. `Player.individualAttributes?` acrescenta 18 valores sem remover os anteriores:

| Técnicos/criativos | Defensivos/físicos | Goleiro/bolas paradas |
|---|---|---|
| `finalizacao` | `desarme` | `reflexo` |
| `passe` | `marcacao` | `defesaDePenalti` |
| `armacao` | `forca` | `saidaDeBola` |
| `visaoDeJogo` | `folego` | `cobrancaDePenalti` |
| `drible` | `explosao` | `cobrancaDeFalta` |
| `cruzamento` | `velocidade` | `cabeceio` |

Todos os jogadores têm todas as chaves no modelo novo, inclusive goleiros e atacantes; especialização emerge dos valores/pesos, não da ausência de campos.

### 6.3 Geração e overall

Fonte: [attributes.ts](src/domain/attributes.ts), especialmente `ATTRIBUTE_NAMES`, `ATTRIBUTE_LABELS`, `POSITION_WEIGHTS`, `POSITION_ALIASES`, `generatePlayerAttributes`, `getPlayerAttributes`, `calculateOverall`, `calculatePositionalOverall`, `playerOverall`.

- Geração determinística por versão do modelo, ID e seed, considerando posição, força-base, idade e traits reconhecidos.
- Valores iniciais inteiros de 1 a 99; recenter/calibração mantém overall da posição de origem dentro de ±1 da força-base na geração.
- Há sete linhas de pesos posicionais, cada uma somando 1. Overall novo é a soma ponderada arredondada, não o atributo do melhor setor.
- Atacante tem peso zero para reflexo/defesa de pênalti; todos os atributos continuam existentes na ficha.
- Traits desconhecidos são neutros e duplicatas não acumulam bônus. Potencial, nome e clube não são força inicial oculta.
- Arquétipos de FW diferenciam referência de área, móvel/pressionador e técnico/mais lento; overall semelhante não implica mesmo comportamento.
- O overall alternativo por posição é diagnóstico/avaliação. Não altera `Player.position` nem garante boa escalação em qualquer slot.
- Evolução posterior conserva frações de seis casas e recalcula overall derivado; ficha não deve converter os atributos de volta para inteiros ao salvar.

A força que entra numa ação depende dos atributos efetivos e do papel do executor, não apenas do overall mostrado. Portanto comparar dois overall iguais não controla velocidade, pressão, qualidade criativa e especialidade de cobrança ao mesmo tempo.

## 7. Motores e lógica de futebol

### 7.1 Determinismo e tempo

[random.ts](src/domain/random.ts) fornece hash uint32 estilo FNV e `randomStep` Mulberry32, retornando valor e próximo estado explicitamente. Não são primitivas criptográficas. A seed de cada fixture deriva da seed da carreira e do ID da partida, independente da ordem de simulação dos outros jogos. A UI usa `crypto.getRandomValues` para criar a seed inicial da carreira, não para sortear cada lance.

O clássico tem 90 passos. Os detalhados fixam no início `endMinute = 93 + floor(U × 5)` (93–97), consumindo o passo inicial do RNG. Não há intervalo com recuperação especial, acréscimos recalculados por interrupção ou prorrogação. Pênalti do motor individual é uma cobrança durante a partida; a disputa pós-jogo de copa pertence a `competitions.resolveShootout`, fora do placar normal.

Pausa não avança minuto/RNG; decisão tática/troca não sorteia novo lance. Finalizar rápido repete o mesmo `stepMinute` do ao vivo. Igualdade pressupõe mesmos dados iniciais e mesma sequência de decisões, não apenas mesma seed. Renderização, gráficos e velocidade de apresentação não consomem RNG do jogo.

### 7.2 Clássico `mvp-1`

Fonte: [game.ts:53](src/domain/game.ts:53), `startMatch`, `advanceMatchMinute`, `simulateMatch`.

O perfil inicial fica congelado: defesa usa média de `defending` dos quatro defensores; meio, `passing` dos três meias; ataque, `finishing` dos três atacantes; goleiro usa `goalkeeping`. Jogador de linha improvisado recebe fator 0,78 no cálculo setorial. Finalizador é sorteado uniformemente entre slots 5–10 usando finalização histórica bruta.

Para cada minuto, mandante primeiro e visitante depois, cada lado pode chutar uma vez. Com `M/A/D/K` representando meio/ataque/defesa/goleiro, `r` ofensivo 0,16, defensivo −0,13 ou equilibrado 0:

```text
criação = clamp(0,13 × exp((M - M_rival)/90)
                 × (1 + r_próprio + 0,35 × r_rival) × mando, 0,035, 0,28)
mando = 1,12 apenas para mandante não neutro; senão 1
qualidade = clamp(0,04 + U × 0,14 + (A - D_rival)/900
                    + 0,07 × r_rival, 0,015, 0,35)
pGol = clamp(qualidade × exp((finalizaçãoExecutor - K_rival)/160), 0,01, 0,5)
```

Um roll define gol e alvo; alvo se menor que `max(0,32, pGol)`. Só há eventos `shot`/`goal`. xG/event.quality recebem **pGol já ajustado por finalizador/goleiro**, arredondado no total a duas casas somente no final. Não comparar diretamente esse significado com a qualidade pré-conversão dos motores causais.

Não há posse contínua, passes individualizados, energia variável, disciplina, trocas, notas, momentum ou IA de decisões no clássico. `clubStrength` é resumo de overall da autoescalação para exibição, não a fórmula de chance de gol.

### 7.3 Detalhado anterior `legacy`

Fonte: [legacyMatchEngine.ts](src/domain/legacyMatchEngine.ts), preservado para continuar estados antigos.

Recalcula força por setores da formação, energia, táticas, posse e contagem de atletas, mas processa ataques dos lados de forma independente: quantidade de passes, recuperação, erro e chance de chute não formam a cadeia causal atual. Criador/assistência podem ser escolhidos no chute sem passe criador precedente. Energia/estatísticas/notas/cartões/IA existem; não atribuir ao legacy a semântica de sequência dos modelos novos.

Efetividade histórica em [tactics.ts](src/domain/tactics.ts), `effectiveAttribute`:

```text
efetivo = base × (0,65 + 0,35 × energia/100) × (posiçãoNatural ? 1 : 0,8)
```

Setores usam `y` dos slots (defesa <50, meio 35.. <78, ataque ≥65), mantendo denominador das vagas mesmo após expulsão. Chance por minuto depende de ataque versus defesa, volume/exposição táticos, parcela de posse, número de jogadores e mando 1,08 não neutro. Qualidade e conversão usam escala própria (conversão exponencial /180); xG soma probabilidade já ajustada. Faltas/cartões são sorteios no processamento de cada lado; não há pancadas nesse loop.

Consumo/minuto é `(0,25 + (100 - staminaBase) × 0,003) × modificadorConsumo × (GK ? 0,4 : 1)`. Reserva entra com energia 100 nesse modelo histórico. IA decide mentalidade a partir de 75 e troca uma por execução em intervalos de cinco minutos entre 55 e 85, priorizando cansado, posição natural e overall. Não corrigir retrospectivamente esse comportamento só para uniformizar motores.

### 7.4 `events-1`: cadeia causal com cinco atributos

Fonte: [matchEngine.ts](src/domain/matchEngine.ts); constantes em [matchBalance.ts](src/domain/matchBalance.ts).

A fachada pública despacha por modelo, mas `teamStrength` desse arquivo é específico do algoritmo `events-1`, não um dispatcher universal de força. O motor reaproveita construção/validação de elenco do módulo anterior, não seu loop. O helper `getEffectivePlayerAttributes` aqui vem de **tactics.ts**: aplica fator `(0,50 + 0,50 × E/100) × adequação(1 ou 0,8)` uma vez aos cinco atributos. Não confundir com o homônimo de `energy.ts`.

Cada minuto executa dois episódios. Cada episódio tem sequência `sN`; eventos têm IDs `eN`, setor (`defensive|midfield|attacking`) e fase (`recovery|progression|creation|finish|restart`). Fluxo:

```text
posse retida ou sorteio inicial
 → recuperação em setor (alta pode gerar interceptação)
 → passes e superação de setor, ou perda/desarme
 → criação por passe real
 → finalização/qualidade
 → conversão e desfecho
 → reinício explícito da posse
```

- Sorteio inicial inclui meio relativo, vantagem numérica, modificador de posse e mando. Posse retida/reinício não é sorteada de novo arbitrariamente.
- Saída/progressão: bola longa usa um passe por estágio, posse/tiki-taka quatro, outros dois; passe errado gera interceptação/turnover, disputa perdida gera desarme.
- Volume base 0,20, ajustado por meio/construção versus defesa/meio rivais, táticas e `(n/11)²`; contra e ultradefensiva têm reduções explícitas. Reinícios perigosos têm taxa própria.
- Qualidade considera movimento criativo, defesa, exposição, contra e bola parada. Finalização/goleiro entram na conversão, não são um bônus global no número de ataques.
- `pGol = clamp(q × exp((finishingEfetivo - keeperEfetivo)/170), 0,005, 0,80)`. xG/event.quality somam **q**, antes dessa conversão; total arredondado a três casas no fim.
- Gol, bloqueio, defesa e fora usam partição histórica desse modelo: limites `p`, `p+b`, `p+b+0,40×(1-p-b)`. Não descrever como a normalização condicional corrigida do modelo individual.
- Passe completo de criação atribui chave/xG criado; assistência do gol pertence ao criador distinto, não a uma seleção desvinculada do passe.
- Gol → saída do rival; fora → tiro de meta rival; defesa → bola com goleiro rival; bloqueio → posse defensiva/transição rival. Há escanteio/rebote reais quando sorteados, preservando posse ofensiva apropriada.

Falta é parte do episódio, com probabilidade 0,045 vezes fatores de faltas/pressão do rival. Cartão usa a falta real; segundo amarelo expulsa. Há pancada rara (0,002 condicional à falta), reduzindo oito de energia, sem tirar disponibilidade/persistir diagnóstico. O reinício de falta nesse modelo pode avançar setor; a preservação territorial mais estrita é melhoria do `attributes-1`.

IA roda a cada cinco minutos e reativamente após gol/vermelho/pancada; ajusta mentalidade a partir de 70 e pode mudar estilo ao vencer. Critérios de troca incluem energia muito baixa, cansaço depois de 55 e amarelo depois de 65. Reserva entra energia 100 por compatibilidade deste algoritmo. Consumo/minuto usa `(0,29 + (100 - staminaBase) × 0,003) × modificadorConsumo × fatorGK`, sem extras por ação.

### 7.5 `attributes-1`: atores e duelos individuais

Fonte: [attributeMatchEngine.ts](src/domain/attributeMatchEngine.ts). Não existe `eventsMatchEngine.ts` nesta base. API: `startAttributeMatch`, `stepAttributeMinute`, `attributeDecision`, `attributeTeamStrength`, `shotConversionProbability`, `resolveShotOutcome`.

Materializa os 18 atributos no início da partida e usa `energy.getEffectivePlayerAttributes` para perdas seletivas. Não aplica mais um fator categórico de improvisação 0,8 a todos os atributos. O papel do slot muda quem constrói/cria/finaliza e a capacidade apropriada; avaliação posicional é usada na IA, não multiplicada globalmente em todos os duelos.

Misturas efetivamente utilizadas:

| Capacidade | Pesos dos atributos efetivos |
|---|---|
| Pressão | marcação 25%, desarme 25%, velocidade 15%, explosão 15%, fôlego 20% |
| Defesa | marcação 40%, desarme 40%, força 20% |
| Criação central | armação 30%, visão 30%, passe 25%, drible 15% |
| Saída | saída de bola 40%, passe 35%, visão 25% |
| Construção lateral | velocidade 20%, explosão 15%, drible 25%, cruzamento 40% |
| Finalização aberta | finalização 70%, explosão 30% |
| Aéreo | cabeceio 65%, força 35% |

Esses percentuais são os **coeficientes atualmente implementados**, provisórios, não pesos de produto aprovados como definitivos. Atores de muitos lances são escolhidos com peso `max(1, capacidade)²`; especialistas de cobrança são os melhores por atributo, desempate por ID.

#### Episódio e criação

1. Retém posse/reinício; sorteio sem posse usa meio relativo e mando. Não lê diretamente os modificadores globais `possession`/`passes` da tabela tática como o legacy.
2. Na saída defensiva, primeira linha rival (slots de linha `y ≥ 50`) pode pressionar construtor defensivo, inclusive GK. Chance de ganhar: `clamp(0,16 + (pressão - saída)/180 + 0,6×(modPressão-1), 0,015, 0,70)`. Cobra custo de pressão; vitória registra recuperação alta/interceptação e transição real.
3. Falta preserva o setor em que ocorreu. Saída/tiro de meta/bola com goleiro/falta distante são consumidos antes da construção; não dão imunidade à falta ao chegar ao ataque. Falta ofensiva pode originar pênalti (sorteio 0,055) ou falta direta/cruzada. Infrator real paga custo de desarme; pancada causal rara conserva a disponibilidade.
4. Passe compara saída/criação do passador com pressão/defesa do oponente. No meio usa 50% passe, 20% armação e 30% visão. Falha atribui interceptação ao defensor real.
5. Condução usa 40% drible e 20% de velocidade/explosão/passe. Progressão compara condução e defesa, pressão rival e vantagem numérica; tentativa custa sprint/desarme mesmo sem êxito.
6. Primeiro escolhe finalizador e depois criador distinto. Criação central/lateral e cruzamento usam quem efetivamente cria a chance, não um candidato anterior descartado. Escanteio permite cabeceador de toda a linha, inclusive CB; cobranças diretas permitem qualquer ativo, inclusive GK especialista.
7. Volume aberto base 0,21, capacidade criadora versus defesa, fatores táticos e `(n/11)²`; recuperação alta aumenta volume com teto, contra/ultradefensiva reduzem. Bola parada tem tratamento próprio, não repetição de todos os fatores abertos.
8. Qualidade aberta base `0,055 + U×0,13 + (capacidadeCriadora - defesa)/1500`, com ajuste aéreo quando lateral, qualidade/exposição táticas e contra. Cabeceio também entra na qualidade aérea, não só na conversão. Limite aberto/aéreo 0,04–0,65; pênalti q=0,76, falta direta q=0,07+U×0,04.

#### Conversão e desfechos

`delivery` distingue `openPlay`, `header`, `penalty`, `directFreeKick`, `crossFreeKick`. Atacante usa capacidade aberta/aérea ou atributo de cobrança. Goleiro usa reflexo, ou 70% defesa de pênalti + 30% reflexo em pênalti; sem GK usa fallback 10.

```text
pGol = clamp(q × exp((capacidadeFinalizador - capacidadeGK)/170), 0,005, 0,96)
se roll < pGol: gol
senão: missRoll = (roll - pGol)/(1 - pGol)
       bloqueio se missRoll < b
       defesa se missRoll < b + 0,40 × (1 - b)
       fora no restante
```

Assim as massas de não gol são condicionais ao fracasso: bloqueio `(1-p)×b`, defesa `(1-p)×(1-b)×0,4`, fora `(1-p)×(1-b)×0,6`. Cobranças diretas têm bloqueio zero e não inventam criador/assistência. xG é q, não pGol. Passe/cruzamento criador conta chave/xG criado e assistência apenas quando de fato há gol com esse criador.

Reinícios após gol/fora/defesa/bloqueio preservam a lógica causal; escanteios/rebotes têm condições próprias e não são aplicados como sequência de rebote de um pênalti. Energia efetiva considera custos já ocorridos no episódio. Energia zero não remove automaticamente o jogador nem termina o jogo.

#### IA individual e trocas

Sem tacticalRules, a IA histórica deste modelo é periódica a cada cinco minutos, **não** reativa como `events-1`. Mentalidade muda pelo placar a partir de 70, ultraofensiva se perdendo depois de 85; não troca estilo. Depois de 55, considera linha com energia <65 e reserva cuja avaliação posicional **efetiva** supere a do cansado por mais de um ponto. Mantém energia real do banco. Troca humana reaproveita validação de status/slots/cinco trocas, mas restaura a energia real do atleta entrante.

No opt-in `tacticalRules:manager-career-1`, perfis são copiados para LiveTeam, e sinais de gols/vermelhos/atletas críticos e último minuto processado persistem em aiReaction. A IA reage após eventos/energia no mesmo minuto, mais checagem periódica de5min; novos sinais furam cooldown3–5min, sem draws RNG extras. Limiar crítico30+skill×0,12, até5trocas com energia real do banco e melhoria posicional>1; skill afeta timing, não garante vitória. Fim de partida não gera reação inútil. Sem marca, hashes de resultados/snapshots históricos permanecem iguais.

### 7.6 Tática e adequação

[tactics.ts](src/domain/tactics.ts), `FORMATIONS`, `validateTactics`, `tacticalModifiers`:

- cinco mentalidades: ultraDefensive, defensive, balanced, attacking, ultraAttacking;
- sete estilos: possession, tikiTaka, counter, buildUp, longBall, highPress, lowBlock;
- cinco formações: 4-4-2, 4-3-3, 4-2-3-1, 3-5-2, 5-3-2;
- padrão detalhado: equilibrada, construção apoiada, 4-3-3.

As coordenadas dos slots são percentuais estáticos. `y` participa da definição de setores/atores; `x` desenha o campo, não modela trajetória ou pé dominante. Alterar formação reinterpreta os mesmos índices de escalação; não redistribui automaticamente o XI.

`matchBalance.ts` contém modificadores de posse, volume, qualidade, exposição, passes, precisão, faltas, consumo e pressão. `tacticalModifiers` multiplica mentalidade × estilo × formação e limita cada chave a 0,75–1,30. Mesmo padrão não implica todos os fatores iguais a 1. Nem todo motor lê todas as chaves: não explicar estilo como bônus universal de força/vitória.

Expulsão deixa slot vazio; denominador setorial conserva a vaga, além dos termos numéricos específicos do modelo. Limite de cinco trocas é total, sem regra adicional de três janelas. Não há reentrada nem substituir atleta expulso por reserva para repor a vaga. Lado L/R/B não influi na matemática atual. Fase recente, entrosamento e moral não existem como fatores persistentes de entrada, embora apareçam nos requisitos.

#### Grade explícita manager-career-1

`formations.ts` define26âncoras imutáveis: GOL,3ZAG,2LAT,2alas defensivos,3VOL,3meias centrais,2abertos,3ofensivos,2pontas,2segundos atacantes,3centroavantes. Cada uma tem ID/label/roleAlias/x/y/sector/position; aliases são avaliações, não posições inventadas da fonte. Os16presets são os cinco anteriores mais4-3-3-fechado,4-1-4-1,4-4-2-losango,4-2-2-2,4-3-2-1,4-5-1,3-4-3,3-4-2-1,3-4-1-2,5-4-1,5-2-3. Validação:11únicas/1GK/>=2defensores/>=1meia/<=5atacantes; setores explícitos, não inferidos de y.

`Tactics` mantém formation histórico e campos opcionais gridFormation/anchors. `validateTactics` permanece antigo; `validateGridTactics`/`tacticalSlots` são o caminho novo. Modificador global de formação é neutro no modo grade, sem duplicar adequação/atributos. `autoLineupForFormation` maximiza soma global de avaliações posicionais por DP de11slots (O(jogadores×11×2^11)), empate lexicográfico por IDs, exclui indisponíveis e usa uma única aplicação de energia por atleta via energy.ts. GK apenas no gol; linha avaliada por atributos, sem fator categórico0,8. Autoescalar clássico não muda.

Movimento pré-jogo altera anchors preservando XI/energia; preset limpa personalizações. Ao vivo, MatchCommand tactics pode conter moveSlot:{slot,anchorId}; motor individual valida destino livre e grade inteira, grava comando/evento uma vez e não preenche vaga expulsa. Não há novo discriminante enviado aos motores protegidos. Grade/commands novos sem marca são recusados nas fronteiras v4/attributes-1. A interface atual acrescenta drag-and-drop como emissão desses comandos validados (§12), sem física contínua.

### 7.7 Estatísticas, notas e momentum

`DetailedEvent`, `PlayerActions`, estatísticas e `momentumByMinute` derivam de ações do motor, não de animação da tela. Nos causais, passes/completos, recuperações, chaves, chutes, bloqueios, defesa e faltas devem conciliar com eventos. Há diferenças de semântica histórica; nunca preencher campos ausentes de partidas clássicas com dados simulados retroativos.

[ratings.ts:54](src/domain/ratings.ts:54), `ratePlayer`: nota por ações cumulativas, não por overall/reputação, nem taxas normalizadas por 90. Sem minutos retorna 6; com participação parte de 6,2. Gols/assistências/chaves/defesas/ações defensivas acrescentam com caps; erros, chances perdidas, cartões e gols sofridos reduzem; precisão de passe e clean sheet por minutos têm parcelas próprias. Faixa final 3–10, uma casa. Coeficientes em `RATING_BALANCE` são originais e provisórios, não notas de fornecedor externo.

`selectMvp` ignora quem não jogou e desempata pela nota exibida arredondada, depois ID em ordem de código, sem RNG. Momentum causal usa eventos (recuperação 2, progressão 5, chute `10 + 75q`), diferença limitada a −100..100; legacy usa outra composição. **Momentum é telemetria de saída**, não multiplicador psicológico que altera chances futuras.


## 8. Energia e desenvolvimento

### 8.1 Energia não é um multiplicador universal

Fonte: [energy.ts](src/domain/energy.ts), `getEffectivePlayerAttributes`, `minuteEnergyCost`, `actionEnergyCost`, `recoverPlayerEnergy`.

No modelo `attributes-1`, a energia corrente do `LivePlayer` é aplicada **uma única vez** aos atributos usados no lance. A curva de desgaste é `(1 - E/100)^1,25`, com perda própria por atributo: físicos como explosão/velocidade caem mais; passe, visão e cobranças caem menos. O motor novo não deve aplicar em seguida a penalidade global dos helpers antigos. Os coeficientes estão no código e são provisórios, não fisiologia validada.

Consumo passivo por minuto:

```text
fatorConsumo = (1,42 - 0,78 × fôlego/99) × cargaIdade × (GK ? 0,43 : 1)
custoMinuto = 0,34 × fatorConsumo × (0,65 + 0,35 × intensidadeLimitada)
              × (1 + max(0, minutosEfetivamenteJogados - 60)/180)
```

Custos adicionais de pressão/sprint/desarme são respectivamente `0,30`, `0,52`, `0,22` vezes o fator de consumo. São custos por ações reais, além do passivo; pancadas leves podem retirar energia separadamente. Minutos do reserva contam a partir da entrada, não desde o início do jogo. Trocas manuais/IA do modelo novo preservam a energia real do banco em vez de restaurá-la a 100.

Recuperação diária individual usa `(7 + 7 × fôlego/99) × fatorEtário × (GK ? 1,08 : 1)`, limitada a 100. O helper calcula recuperação; a política de agenda pertence à carreira. Nos modelos detalhados anteriores, a recuperação de carreira continua `8 × dias`, teto 100, sem aplicar silenciosamente a regra nova.

### 8.2 Desenvolvimento real e seus limites

Fonte: [development.ts](src/domain/development.ts), `TRAINING_FOCI`, `developPlayer`; integração em [roundSimulator.ts:106](src/domain/roundSimulator.ts:106).

Seis focos: equilibrado, finalização, armação/passe, defesa/pressão, físico/fôlego e goleiros. O foco é do clube controlado para a próxima rodada, não uma agenda individual editável. Outros clubes usam foco equilibrado.

`developPlayer` é função pura: recebe jogador, seed, minutos, nota, foco, fase/rodada; devolve novo jogador e metadados de evolução. Usa:

- potencial fonte 1–10 para crescimento; teto determinístico aproximado `clamp(54 + potencial × 4 + variaçãoHash[-4..4], 1, 99)`;
- participação real e performance: exposição por minutos, fator `0,60 + nota/10 × 0,80`, base de treino `0,12 + exposição × performance`;
- foco (alvos `1,8`, demais `0,55`, equilibrado `1`), idade, espaço até teto e variação seeded `0,85..1,15`;
- declínio físico a partir de 30, técnico de linha depois de 34 e habilidades de goleiro depois de 35, com curva própria;
- atributos finais 1–99, seis casas decimais e overall derivado recalculado.

Teto de potencial não rebaixa instantaneamente um atleta já acima dele. Na integração v2/v3, cada membro dos elencos atuais evolui uma vez no **commit válido da rodada**. No calendário v4, o treino-base é diário (delta neutro de developPlayer dividido por sete), e o jogo soma apenas a diferença entre evolução com minutos/nota reais e a base neutra do mesmo contexto, evitando duplicar treino/declínio-base. Quem não participou recebe minutos 0 e nota neutra 6 para treino, sem inventar minutos ou nota de partida. Últimos deltas e diferença de overall ficam em `attributeDevelopment`; não existe diário histórico completo de todos os treinos.

`phase: 'season'` agrega 38 períodos como alternativa da API, não bônus cumulativo. A virada v4 **não chama developPlayer**: mantém os atributos já evoluídos, zera apenas os deltas exibidos e soma um ano de idade aos ativos. O treino da temporada seguinte usa essa idade. Não há aniversário individual durante o ano; v1/v2/v3 conservam as regras anteriores.

## 9. Carreira, calendário e fechamento de rodada

### 9.1 Calendário v4 e competições genéricas

Fontes: [calendar.ts](src/domain/calendar.ts), [competitions.ts](src/domain/competitions.ts), [dates.ts](src/domain/dates.ts), [docs/calendario-competicoes.md](docs/calendario-competicoes.md). `advanceDay` é puro e retorna exatamente data+1 com um dia de recuperação/treino, ou recusa a operação. `resolveCalendarAIDate` fecha IA da data atual sem avanço e gera transição matchday; advanceUntilNextPause e tick visual chamam esse fechamento antes de advanceDay. Isso permite encerrar a última data da IA sem falso dia extra. Jogo humano ou decisão bloqueia salto. `advanceUntilNextPause` repete até jogo humano, decisão ou todos os torneios completos. No último dia, IA pode concluir sem avançar além da janela. A próxima temporada exige a ação explícita advanceToNextSeason, descrita a seguir.

Ligas: uma ou duas voltas, tier/vagas preparados, desempates configuráveis e prêmio por posição. Copas: sorteio seeded, bye sem partida, uma/duas pernas e final configurável; fase seguinte só nasce após toda fase atual. Aggregate sem gol fora; empate exige shootout na última perna. Shootout usa ativos, GK e atributos efetivos cobrancaDePenalti versus defesaDePenalti/reflexo, RNG determinístico próprio; kicks/placar/vencedor separados, sem gols extras na artilharia. `group-knockout` e `national-team` são recusados como jogo ainda não implementado.

IDs novos incluem temporada, competição, fase/rodada e confrontos: `s2027/bra:liga/r01:bra:a:bra:b` ou `s2027/bra:copa/cup1-t1-l1:bra:a:bra:b`. Janela atual fica no mesmo ano civil. Agenda padrão: liga aos domingos a partir de14/janeiro; copa quartas a cada14dias por perna. Datas explícitas/startDate/intervalDays são alternativas. Reserva conservadora de todos os participantes em cada data de copa impede sobreposição futura para qualquer vencedor; não há remarcação automática.

`startCalendarMatchday` considera todos os fixtures pendentes da data e elegibilidade daquela competição. Reutiliza passos/decisões do motor detalhado. `commitCalendarMatchday` reexecuta seed+decisões para verificar sessão, fecha todos os jogos atomicamente, atualiza disciplina, energia, desenvolvimento incremental, fase/prêmio e ledger. Não chama prepareNextRound nem acrescenta três dias.

### 9.1.1 Virada de temporada, histórico e base

Fontes: [seasonTransition.ts](src/domain/seasonTransition.ts), [seasonTypes.ts](src/domain/seasonTypes.ts). `advanceToNextSeason` exige todas as competições e fixtures concluídas e nenhuma decisão de base pendente. Cria `seasonState.model=season-transition-1` somente na primeira virada; preserva origin e ledger, sem converter v1/v2/v3. SeasonState guarda clubes-base/competições/opções atuais, histórico, aposentados, levas e registros financeiros congelados dos gerados. Getters calendarBaseClubs/calendarCompetitions/calendarOptions separam estado atual da origem imutável. Transferências antigas permanecem no ledger, mas só as da temporada atual são reaplicadas ao elenco-base atual.

Ordem: histórico → trocas de divisão → idade/aposentadoria → base → reset/agenda. Histórico contém campeão e tabela completa das ligas, vencedor/finalista de copas, placares/penais compactos e resumo anual por atleta/clube (ano, jogos, gols, assistências, média), com líderes agregados por atleta mesmo após transferências. Não guarda eventos por minuto ou momentum das temporadas fechadas. Ledger/prêmios e traces de comandos/transições permanecem; replay reconstrói o passado e compara o arquivo final, não aceita checkpoint cego.

Pirâmide agrupa país único dos clubes e namespace de competição; `country`/`pyramidId` opcionais podem desambiguar. Tiers consecutivos e vagas recíprocas precisam coincidir, preservando o tamanho de cada divisão. Trocas usam tabelas anteriores simultaneamente, não classificação já alterada. Uma única liga conserva participantes sem erro por ausência de destino. Ligas duplicadas no mesmo tier, país misto ou vagas incompatíveis são recusadas explicitamente. Copas mantêm participantes.

Aposentadoria seeded por jogador/ano após idade+1: linha começa34, GK37, chance provisória min(0,9;0,025×(idade−início+1)^1,5), obrigatória aos43/45 respectivamente. Aposentado sai do ativo, mas registro/atributos finais e histórico permanecem. Cada clube recebe no mínimo três jovens16–18, acrescidos conforme déficits do elenco. IDs namespace:newgen:sANO:slug-hash:n;18atributos via generatePlayerAttributes, potencial estimado3–10 e força provisória relativa à reputação. IA integra a leva e garante2GK/18atletas e10linha. Humanos recebem pendentes: promoteYouthPlayer/releaseYouthPlayer exigem ator e transição própria; reposição emergencial mínima1GK/10linha é automática e explicitamente marcada, nunca um elenco inválido. Pendentes precisam ser decididos antes de outra virada.

Reset zera resultados/estatísticas/ratings e disciplina por torneio, restaura energia100 e autoescala gestores; não duplica desenvolvimento. Datas explícitas, janelas e eventos são deslocados pelo aniversário civil;29/fevereiro vira28 em ano não bissexto. Datas padrão são geradas novamente por dia da semana. Fixture/chave contém novo ano. Não há número fixo de temporadas jogáveis; persistem limites técnicos de ano3000/ISO e32MiB, crescimento de histórico/ledger e custo síncrono do replay (não memória infinita).

### 9.1.2 Criação v3 e classificação histórica

No moderno, `createModernCareer` constrói origem própria, arrays de competições e treinador solo; `competitionSchedule` usa `competitionId/rN:home:away` e vincula cada fixture à competição, com seed derivada do ID completo. Cada liga possui calendário/participantes próprios; tabelas filtram competição. Ligas disjuntas avançam juntas pelo round global, inclusive com durações diferentes. A liga curta só recebe prêmio no próprio último round; não continua pagando folha após encerrar. Sem implementação de mata-mata ou promoção automática. O texto clássico a seguir mantém semântica dos saves anteriores.

Fontes: [game.ts](src/domain/game.ts), `createCareer`, `createSchedule`, `autoLineup`, `validateLineup`, `standings`; [roundSimulator.ts](src/domain/roundSimulator.ts), `detailedStandings`.

`createCareer` clona clubes/metadados/competição, normaliza seed para uint32, escolhe escalação automática, postura equilibrada e rodada 1. O calendário usa método circular determinístico sobre a ordem dos IDs, alterna mando e inverte confrontos no returno. Suporta quantidade ímpar com folgas, embora o dataset atual tenha vinte. Fixtures usam identidade `r{rodada}:{mandante}:{visitante}`; não há datas, fusos, adiamentos, mata-mata ou janela de transferências.

Pontuação é 3 por vitória e 1 por empate; desempates são pontos, vitórias, saldo, gols pró e ID do clube. Não chamar isso de regulamento oficial de uma liga real. A forma no domínio contém a sequência de resultados concluídos; a tela recorta cinco. Ao terminar a rodada 38, a carreira fica em 39 e não inicia temporada seguinte.

`autoLineup` usa onze slots históricos de 4-3-3, priorizando posição natural, depois overall e ID estável. `validateLineup` exige onze IDs distintos do clube e goleiro só no slot do gol, não naturalidade de todos os jogadores de linha. No detalhado histórico, Autoescalar conserva essa ordem-base. Apenas manager-career-1 usa o otimizador de grade descrito em7.6.

### 9.2 Clássico: sessão temporária e commit

[round.ts](src/domain/round.ts) expõe `startRoundSession`, `advanceRoundMinute`, `finishRoundSession`, `commitRoundSession`. Inicia todos os jogos da rodada, avança-os juntos até 90 e só então devolve carreira com todos os resultados e `round + 1`. O modo rápido `advanceRound` usa as mesmas partidas/seeds e o mesmo loop de minuto.

Cada seed de fixture deriva de `hash(career.seed + ':' + fixture.id)`. Commit rejeita rodada incompleta/repetida, fixtures duplicadas/ausentes, confrontos e seeds inconsistentes. Sessão clássica não tem fingerprint integral nem campo de pausa: a UI controla pausa e bloqueia alteração de elenco/tática/arquivos. Não tratar `commitRoundSession` como decoder de arquivo arbitrário de partida.

### 9.3 Detalhado: origem, elegibilidade e rodada

[roundSimulator.ts](src/domain/roundSimulator.ts):

1. `migrateCareer` cria origem clonada, mapas persistentes com energia 100 e contadores, recupera gols clássicos conhecidos, preserva rodada e usa `events-1`. Não inventa assistências/notas/cartões de jogos clássicos.
2. `activateIndividualAttributes` materializa os 18 atributos de todos os jogadores atuais em mapa próprio e muda as próximas partidas para `attributes-1`; não reescreve origem/histórico.
3. `startRound` usa fixtures da origem, clubes atuais projetados, energia persistente e elencos sem suspensos. No moderno, encontra o treinador de cada lado e usa seu managerState; **todos os clubes humanos ficam sem IA**, inclusive quando se enfrentam. Os demais recebem configuração padrão/IA. No legacy, mantém a seleção singular antiga.
4. API direta pode cair em autoescalação quando a escalação própria contém indisponíveis; a UI é mais restritiva e exige corrigir suspenso antes de iniciar.
5. `pauseRound`, `resumeRound`, `decideRound`, `stepMinute` e `finishRound` controlam a sessão. `decideRound` moderno exige managerId/clubId que correspondam ao treinador e a um lado daquele fixture; não presume que o clube singular da origem seja a única pessoa humana. Interface solo fornece esse ator explicitamente. Não há autenticação de rede: o futuro host ainda precisará vincular conexão a ator.
6. Cada jogo termina em seu fim previsto (93–97); os já concluídos aguardam os outros, sem novos passos. Rodada só termina quando todos terminam.
7. `commitRound` verifica status/rodada/fingerprint, conjunto de fixtures, times, seeds e ausência de resultados prévios. Grava todos os resultados, atualiza disciplina/energia/gols/assistências/tática, aplica desenvolvimento e totais de notas, fecha economia moderna auditável, incrementa rodada e retorna o clone completo.

No moderno, tática final de cada clube humano persiste no managerState correspondente; no antigo mantém tática singular. Escalação base não vira automaticamente o XI final. Cada foco humano alimenta seu clube no desenvolvimento; não há foco compartilhado entre todos os gestores.

### 9.4 Fingerprint e disciplina

`simulationFingerprint` em [management.ts:110](src/domain/management.ts:110) é `JSON.stringify` da carreira inteira, exceto o conteúdo da watchlist. Não é hash criptográfico nem serialização canônica: alterações de representação/ordem também podem afetar a string. Serve para impedir commit sobre outra carreira; snapshots internos continuam entradas confiáveis, não conteúdo autenticado.

Watchlist é exceção deliberada: observar um jogador durante a rodada não altera parâmetros da simulação e não invalida commit. Treino, atributos, transferências, energia, táticas, escalação e resultados não têm essa exceção.

Disciplina no fechamento:

- clube que disputou a rodada cumpre uma unidade de suspensão preexistente;
- acumuladores recebem ações reais da partida;
- `yellowCycle += amarelos`; novas suspensões somam `vermelhos + floor(yellowCycle/3)`; ciclo passa a `yellowCycle % 3`;
- clube de folga não cumpre suspensão nesse laço; descanso físico da agenda inclui folga.

É regra simples/provisória, não reprodução certificada de regulamento. Segundo amarelo e ciclo podem produzir parcelas aditivas. Não há tribunal ou lesão persistente. Esse contador global é compatibilidade v2/v3; no calendário v4 a autoridade é `disciplineByCompetition[competitionId][playerId]`, com suspensão/ciclo isolados e cumprimento somente no torneio disputado.

### 9.5 Descanso não acontece dentro do commit

`commitRound` conserva a energia final. `recoverPlayers(career, days)` aceita inteiro de 0 a 30 e soma recuperação; repetir essa função repete o descanso. **Idempotência** está em `prepareNextRound`: aplica três dias uma vez por número de rodada e grava `restedRound`.

No caminho v2/v3, o controlador React chama `prepareNextRound` imediatamente após concluir/commitar, além de preparar antes de iniciar quando necessário. Portanto a UI normalmente mostra energia já recuperada para a próxima rodada, enquanto `lastRound` mantém o snapshot final sem esse descanso. Não há calendário real de três dias nem botão livre para recuperar indefinidamente.

## 10. Gestão, mercado e finanças

Fontes: [management.ts](src/domain/management.ts) para v3; [calendar.ts](src/domain/calendar.ts) e [calendarEconomy.ts](src/domain/calendarEconomy.ts) para v4. Regras **versionadas e provisórias**, não um sistema econômico completo. As subseções de rodada abaixo descrevem v3 preservado; v4 tem política mensal própria.

### 10.1 Estado e projeção

`upgradeManagement` preserva a economia antiga de saves importados. Carreiras criadas por `createModernCareer` usam gestão v3 e `economy.model=round-ledger-1`; o padrão React atual usa CalendarCareer/ledger mensal separado. `Management` guarda `startedRound`, `watchlist`, `transfers` e `ratingTotals`. Cada `Transfer` contém `{ round, playerId, from, to, amount }` e no moderno também `id`/`managerId`: não há duração de contrato, salário negociado, bônus, taxa ou estado de contraproposta.

`baseClubs` reconstrói propriedade pela origem e ledger ordenado até a rodada pedida. `currentClubs` sobrepõe atributos/overall atuais no modelo novo. Assim é possível consultar dono histórico, **mas não voltar o vetor de atributos no tempo**. A evolução só guarda vetor atual/últimos deltas.

Economia usa o overall/idade da base histórica. `financialCareer` e a projeção financeira impedem que treino reprecifique uma compra antiga ou a torne inválida no load. O preço exibido não deve ser explicado como fórmula aplicada ao overall evoluído visível.

### 10.2 Fórmulas efetivamente implementadas

Valores monetários são inteiros em reais simulados, não dados financeiros reais:

```text
valor = round(overallBase³ × max(0,45, (45 - idade)/20) / 1000) × 10000
salárioReferência = max(1000, round(valor/2000) × 100)
caixaInicial = round(20% × soma dos valores do elenco da origem)
caixaAtualAntigo = caixaInicial + vendas - compras
caixaAtualModerno = caixaInicial + soma dos montantes assinados do ledger econômico
folhaAtual = soma dos salários de referência da propriedade atual
limiteFolha = round(130% × folha do elenco da origem)
pedido = round(valor × (titularFinanceiro ? 1,25 : 1,05))
interesseAtleta = overallBase <= média de TODO elenco comprador + 12
```

“Titular financeiro” deriva da autoescalação sobre a força-base/propriedade atual, não do XI escolhido pelo usuário nem do XI ao vivo. Antes da gestão, a consulta do Mercado usa `sourceStarter`; o marcador **T** no Elenco usa a escalação realmente escolhida. São três conceitos distintos.

Vendedor aceita apenas se não for o clube próprio e se ainda puder autoescalar após remover o atleta (um GK e dez de linha). Não garante substituto ideal por posição ou elegibilidade disciplinar de todos. `transferPreview` dá motivo por prioridade: já próprio, falta de interesse do atleta, inviabilidade do vendedor, caixa insuficiente ou folha excedida.

### 10.3 Compra e observação

`finalizeTransfer` exige gestão v3, rodada não ativa (parâmetro fornecido pelo chamador), preview elegível e oferta safe integer entre pedido e caixa. Acrescenta transferência para o clube gerenciado na rodada corrente ainda não jogada. Não altera `origin`; projeção disponibiliza jogador no elenco. A interface confirma a compra e passa a existência real de sessão como bloqueio, inclusive pausada.

É conclusão imediata, não leilão, espera de dias ou sequência de negociações. É possível oferecer mais que o pedido dentro do caixa, mas isso não cria um sistema de contrapropostas. `toggleWatchlist` só muda metadado e continua permitido durante sessão.

`ratingTotals` agrega notas detalhadas existentes (soma e aparições), não atribui notas a jogos clássicos. No save antigo, salário continua apenas referência/limite e caixa varia por transferências. No moderno, salário-base do **elenco de propriedade atual** é debitado proporcionalmente por rodada, conforme a seção seguinte. Evolução não muda retroativamente a base salarial. `transferPreview`/`finalizeTransfer` exigem ator explícito no moderno; compras entre clubes humanos são recusadas por não haver negociação bilateral.

### 10.4 Economia de rodada auditável

[economy.ts](src/domain/economy.ts) define coeficientes originais provisórios em `ECONOMY_RULES`; `applyRoundEconomy` é chamado uma única vez dentro do commit válido e reutilizado pelo replay. `economy` contém `initialClubs` e `clubs` com `{reputation,stadiumCapacity}`, inicializados da base, mais `ledger: LedgerEntry[]`.

Cada lançamento guarda ID determinístico (até512 caracteres para vínculos derivados; IDs de entidades/fixtures permanecem até200 no codec),round,clubId,tipo e amount seguro; vínculos opcionais fixtureId,competitionId,transferIndex,managerId e previous/next para estado. Tipos transfer/ticket/wages/prize movimentam caixa; reputation/capacity têm amount0. Duplicata é recusada. Transferência gera entrada no vendedor e saída no comprador.

```text
campanha = pontos/(jogos×3); sem jogos = 0,5
posiçãoRelativa = (n-1-rank0based)/(n-1); sem jogos = 0,5
ocupação = min(1,0,35 + 0,035×reputação + 0,20×(campanha+posiçãoRelativa)/2)
bilheteriaMandante = floor(stadiumCapacityDinâmica×ocupação)×R$30
folhaRodada = -round(somaSaláriosBaseDoElencoAtual×12/rodadasDaCompetição)
prêmioFinal = round((n-rank0based)×R$100000×(1+reputaçãoDinâmica)/tier)
```

Bilheteria usa tabela/reputação anteriores ao jogo e capacidade dinâmica, não capacidade congelada da origem. Depois do resultado, reputação sobe0,01 na vitória,cai0,01 na derrota,empate0, limitada0..10. Prêmio usa classificação final e estado dinâmico após último jogo. Folha é cobrada de todos clubes da competição ainda ativa, inclusive folga, uma vez por round. Não há débito para liga já concluída. Dinheiro inteiro/soma segura; saldo pode ficar negativo por obrigações posteriores, sem invalidar compra que tinha caixa na data de assinatura.

`updateStadiumCapacity` é setter técnico explícito/auditado, não tela de obras nem modelo de custo de ampliação. Mudança durante sessão invalida fingerprint do fechamento. Não há construção/expansão de estádio jogável adicionada. `currentClubs` projeta reputação/capacidade atuais para consultas.

[modernSave.ts](src/domain/modernSave.ts) reexecuta em ordem os blocos de finanças de rodada, compras e alterações de capacidade, reconstruindo propriedade/caixa/estado dinâmico histórico. Usa os mesmos redutores, compara lançamentos e estado final, valida baseline com origem. Não compara compra apenas contra o saldo final nem cobra retroativamente saves antigos. Isso é consistência auditável, não assinatura ou autoridade de rede.

### 10.5 Economia por data (v4)

`calendar-ledger-1` registra id/date/sequence/clubId/type/amount e vínculos de fixture/competição/ator; sequence é a posição da transição e ordena operações do mesmo dia. `calendarCurrentClubs` reproduz propriedade por data e sequência. No caminho sem mercado contratual, preços e salários são da fonte congelada, não do overall treinado; market-contracts-1 usa contratos e novas avaliações conforme10.7. Bilheteria aplica capacidade/reputação dinâmicas por mandante/fixture; em copa a campanha é neutra0,5. Reputação responde ao resultado normal (não ao shootout). Prêmios são por posição de liga ou avanço/título de copa, únicos.

Folha é uma soma mensal integral por clube, independentemente do número de torneios, inclusive em mês sem partida. Fecha o mês que está saindo na passagem ao mês seguinte; no encerramento antecipado de todas as competições, cobra o mês final integral uma vez, sem proporcionalidade de mês parcial. ID wages:YYYY-MM:club impede duplicação. Elenco de propriedade atual no fechamento determina salários de referência. No caminho histórico, transferências usam janelas configuradas (padrão janeiro/julho), caixa/viabilidade e ator explícito, sem negócio bilateral entre clubes humanos; market-contracts-1 usa as etapas privadas descritas em10.7. Setter de capacidade permanece técnico, sem obras.

Replay v4 usa os mesmos redutores em ordem cronológica e rejeita alteração de lançamentos, datas, compras, estado econômico e resultados. Não aplica política mensal em saves v3 antigos.

### 10.6 Extensão living-club-1 (implementada, fórmulas provisórias)

A extensão histórica passa explicitamente `living-club-1` no sexto argumento de createCalendarCareer; novas carreiras React usam a extensão inclusiva market-contracts-1 descrita em10.7; a API sem esse argumento e saves v4 sem `origin.rulesVersion` conservam integralmente as regras anteriores. O estado opcional `living` é canônico e validado pelo replay completo, não por projeção. v1/v2/v3 e modernSave não recebem a extensão. A reputação histórica0..10 do ledger anterior permanece como compatibilidade; o valor vivo0..100 é separado em living.clubs[id].reputation. calendarCurrentClubs projeta value/10 para consumidores antigos, sem alterar a origem; geração de jovens e novos prêmios usam essa projeção viva. Reputação não entra na probabilidade de gol.

[reputation.ts](src/domain/reputation.ts) configura prestígio0..1000 por metadados opcionais Competition.prestige; fallback usa somente format/tier, nunca nome. Ligas/estaduais sem override fixo usam piso e média dos até quatro melhores inscritos; coeficientes provisórios. Faixas Local<25,Emergente<45,Médio<65,Grande<83,Elite até100. Ganhos contextuais por resultado/título são atenuados acima do teto do torneio; apenas competição continental/mundial com prestígio>=750 cria Elite. Estado já conquistado não volta à categoria inicial. Quinta temporada sem campanha expressiva inicia decadência gradual. Intercontinental elimina contribuição cumulativa derby/challenger no fechamento anual.

[stars.ts](src/domain/stars.ts) mantém none/yellow/red fora da origem. Primeiro ano usa apenas flags explícitas star/world_class; bases sem esses flags não ganham estrelas inventadas. Prêmios anuais calculados a partir de ações verificadas: seleção por setor, gols, assistências, goleiro, defensor e meio. Amarela exige60%dos jogos da liga durante vínculo, média>=7,35 e distinção; manutenção exige participação/nota, perda após dois anos abaixo. Melhor do Mundo e nova vermelha só são eleitos se há continental/mundial configurado, múltiplas vermelhas coexistem; declínio de dois anos rebaixa antes para amarela. Registro anual soma ações e nota por aparição; ponderação de prestígio é aplicada uma vez na pontuação mundial. Coeficientes de prêmios são heurísticos; protagonismo em títulos exige aparições verificadas pelo mesmo atleta/clube/torneio, inclusive antes de transferência. Estrelas aumentam atratividade de contratação em no máximo três pontos de tolerância de overall-base, sem reescrever negócios passados. No motor individual apenas jogador projetado com starStatus tem bônus limitado de passe/visão2,5%/5,5% e custo de energia0,99/0,98; sem bônus global duplicado ou sorteio adicional. Mentoria usa melhor estrela>=25 do mesmo setor para jovem<=22, multiplicando somente deltas positivos em1,08/1,15; não soma outra evolução anual.

[commercial.ts](src/domain/commercial.ts) mantém três perfis master/fornecedor/TV relativos a reputação viva, capacidade, divisão e estrelas. Duração1/2/3temporadas, data/sequência de assinatura, torneios já concluídos e fixo/bônus por título/G4/acesso/multa/meta assinada ficam congelados; receitas fixas são anuais e bônus/multa fecham uma vez por temporada. Torneios encerrados antes da assinatura não geram objetivos retroativos no ano inicial. Bônus de acesso usa o mesmo plano de participantes da virada e exige destino efetivo, não apenas promotionSlots. IA escolhe pelo caixa/reputação/filosofia; humanos escolhem nas telas. A atribuição inicial IA é provisória até definir os gestores: addCalendarManager, permitido somente antes das operações, retira os contratos e lançamentos provisórios daquele clube e libera suas três escolhas; replay faz a mesma preparação. TV representa perfil financeiro, com rights collective padrão ou individual configurado, sem licença exclusiva fictícia. Sócio é plano popular/equilibrado/premium com receita mensal própria, não patrocinador. Ledger calendar recebe commercial/membership e contractId, replay reexecuta comandos commercial/ticketPrice/membership na ordem original e compara estado integral. Ingresso inteiro>=0 livre, recomendado por divisão/reputação; preço excessivo reduz ocupação progressivamente e aprovação, podendo zerar a demanda em preço extremo (sem piso de espectadores que produza overflow), com estado de boicote persistido após a bilheteria. Não há assinatura nova após o fechamento da temporada; ofertas expiradas retornam na seguinte. UI não mostra a fórmula nem prevê público.

[board.ts](src/domain/board.ts) deriva meta de reputação/força/divisão/filosofia. Aprovações0..100 e avisos estruturados<35/ultimato<20; liga é avaliada somente quando tem nova partida, copa usa seu próprio resultado/prestígio e não reaplica a campanha antiga da liga. Não implementa demissão nem troca de clube. Virada conserva reputação/aprovações/contratos/ledger, renova metas/ofertas expiradas e zera apenas os acumuladores esportivos anuais. UI mínima acrescenta dados no Dashboard, estrelas nas listas/fichas, premiações em Histórico e controles em Finanças, sem CSS/layout novos. Testes e verificações desta extensão são registrados separadamente; não interpretar os marcos históricos seguintes como certificação atual.

### 10.7 Mercado contratual market-contracts-1 (validado localmente, calibração provisória)

O incremento de mercado introduziu a marca explícita `market-contracts-1`, que inclui a base living-club descrita em10.6. Saves sem marca e `living-club-1` permanecem no caminho anterior, sem migração; `modernSave.ts`, `detailedSave.ts`, `economy.ts` e `classicSave.ts` não recebem alterações. A API sem sexto argumento permanece histórica. Nenhum agente livre inicial é inventado.

[contracts.ts](src/domain/contracts.ts) mantém registro próprio de atletas, contratos (`ownerClubId:null` para livre), clube tomador separado, salário mensal, vigência por temporada civil, papel, luvas, multa e beneficiário/percentual de venda futura. A projeção de elenco usa clube de atuação, não substitui propriedade. Eventos de propriedade com data/sequência conservam consultas históricas; livres conservam registro/atributos. Origem imutável; salários e duração iniciais são simulação seeded, não contratos oficiais. Novos contratos/projeções são exclusivos da marca nova.

Assinaturas congelam taxa, salário, luvas, duração, papel, multa, venda futura, parcela salarial e opção de empréstimo. Acordos fora de janela ficam em pendingTransfers até a primeira abertura elegível; recursos/folha comprometidos são considerados e condições materiais revalidadas sem reprecificar. Multa integral dispensa aprovação do vendedor, não do atleta. Pré-contrato nos últimos seis meses chega somente após expiração e em janela. Empréstimo conserva proprietário, reparte o salário vigente0..100% e qualquer aumento temporário prometido é pago integralmente pelo tomador (avaliação do atleta usa essa remuneração efetiva), retorna após o último dia; opção é explícita com pacote permanente acordado, nunca compra automática. Revenda liquida percentual bruto debitando vendedor e creditando beneficiário em lançamentos vinculados. Renovação conserva beneficiário anterior. Dinheiro inteiro seguro, IDs de efeitos únicos e ligações contractId preservam auditoria. Não há salário diário proporcional: fechamento mensal integral já existente usa contratos/parcelas apenas no novo modo.

Calendário processa expirações/retornos/chegadas, respostas e planejamento IA após mudar a data. Virada processa marcos contratuais entre fim antecipado e início seguinte em ordem civil, recalculando marcos criados por chegadas, sem partidas, treino ou meses adicionais de folha nesse intervalo. Envelhecimento/aposentadoria/base permanecem seeded; livres não somem na poda anual. Retirados não são negociáveis. Decisões novas da base registram contratos próprios.

[satisfaction.ts](src/domain/satisfaction.ts) usa minutos reais por oportunidade elegível, graça de3jogos e horizonte decrescente8; expectativas provisórias70/55/30/15/8 por pilar/importante/rotação/promessa/dispensável, com ajustes secundários limitados de estrelas/contexto. Dois déficits geram inquietação, cinco insatisfação; participação adequada recupera etapas pré-formais. Recusa justa reiterada ou recusa justa durante insatisfação pode formalizar pedido. Insatisfeito/formal não renova; somente pedido formal desabilita mentoria. Suspensão não conta como banco; hook de indisponibilidade longa não inventa lesão.

[negotiation.ts](src/domain/negotiation.ts) separa negociação privada clube/atleta, respostas seeded1–3dias, até duas contrapropostas, vendedor humano com decisão explícita e rejeições formais. Valoração contextual usa overall atual18atributos, idade/potencial, prazo, estrelas, forma e exposição; coeficientes provisórios, nunca identificadores por nome. Vendedor considera importância/cobertura/finanças/contrato/satisfação e atleta considera salário/luvas/duração/papel/multa/reputação. Disputa compara pacote global e desempata por ID; somente humanos perdedores recebem uma chance de melhoria por um dia, sem privilégio equivalente da IA. Reconhecer aviso não aceita contrato nem congela prazo. Projeção UI filtra participantes; estado local completo não é mecanismo de segurança/rede multiusuário.

[aiMarket.ts](src/domain/aiMarket.ts) planeja semanalmente por fase seeded, no máximo uma proposta por clube/data, até96candidatos avaliados monetariamente; humanos nunca são operados automaticamente. Renovações/pré-contratos podem ocorrer no ano, compras/empréstimos em janela. Reservas de caixa/folha e2–3folhas de operação, reputação/filosofia, jovens/livres/empréstimos ou melhora do XI orientam propostas. Alvo2GK/18atletas, cobertura por posição e tetos suaves GK3/CB6/FB6/MF8/FW6/28evitam acúmulo em compras; reposição de base da virada é regra distinta. Não há limite rígido global de28 nem mínimo inviolável por simples planejador: base da virada é regra distinta, multa integral pode forçar saída e elencos inicialmente insuficientes não são preenchidos por negociação instantânea. Saídas normais da IA reservam pendências e revalidam cobertura na assinatura/chegada, incluindo dois goleiros; exceção financeira exige reposição já pactuada e XI viável. `longTermUnavailableIds` permanece entrada técnica nos modos anteriores; staff-injuries-1 fornece afastamentos médicos reais>=60dias (§10.9).

UI mantém tema/CSS e shell existentes. Mercado apresenta quatro abas, formulários e negociações/histórico privados; contrato/papel/satisfação e renovar/listar/emprestar ficam na gaveta do elenco, sem alargar linha recolhida. Observação permanece disponível; ações bloqueadas em sessão/avanço. Validação17/12/2026: check248casos/247PASS/0falhas/1ZIP externo opcional ignorado, tipagem/build aprovados; focados38/38 e regressões de revisão5/5; Edge25/25dev e25/25produção. Duas temporadas sintéticas completas17partidas/ano produziram saves1.671.001/1.918.567bytes e61/68transições, com replay e mínimos/cobertura do cenário verificados. Inspeção produção claro/escuro/375px sem overflow e sem erros de console/rede. Não equivale a calibração definitiva, stress com1024clubes ou validação de toda configuração possível; detalhes/histórico em PROGRESSO.

### 10.8 Sistemas ainda ausentes

Recrutamento externo de base permanece ausente; o chefe de observação influencia somente a leva anual e a incerteza exibida. Lesões persistentes existem apenas na extensão staff-injuries-1 (§10.9). Mercado contratual existe em market-contracts-1 e extensões inclusivas; carreiras anteriores preservam transferência imediata e o filtro Livre vazio. Comercial/reputação viva permanecem na base10.6; modalidades comerciais não descritas ali continuam ausentes.

### 10.8 Carreira profissional manager-career-1 (implementação local, calibração provisória)

Esta marca inclusiva permanece disponível pela API; novas carreiras React agora usam sua extensão staff-injuries-1 (§10.9). API createCalendarCareer sem sexto argumento e saves sem marca/living/market não migram. `professional` contém profiles,clubManagers,humanCareers,totals,vacancies,applications,offers,notices,ultimata,history,processedMatches e guardas de data/ano. Humanos mantêm IDs e managerStates durante desemprego; autoridade de clube exige vínculo atual não nulo. Até4humanos no domínio, UI solo; v3 HumanManager permanece intocado.

Perfis sintéticos seeded por clube/pool têm idade/nacionalidade/reputação/formação/estilo/mentalidade/skill/salário/vigência. Humanos iniciam reputação20,skill50,sem especialidade e salário contextual congelado ao empregar. Afinidade IA de mercado é soma limitada dos18atributos por estilo, sem idade/nome/nacionalidade/posição na afinidade; não usa estereótipo etário. A antiga preferência jovem só permanece nos modos anteriores. Perfil do novo técnico orienta novas avaliações, não reprecifica acordos assinados.

Passagens guardam clube/início/fim/temporada/sequência/motivo, W/E/D/gols, minutos reais de atletas e de jovens<=21, intervalos reais de estilos por relógio, participações por competição e títulos únicos com>=1partida comandada pelo campeão. Captura responsável anterior ao jogo, atribui antes de demitir. Reputação ajusta resultado contextual×0,18 e título1+prestígio/200 (provisório). Especialidades são informativas: estilo>=6jogos e540min; jovens>=6jogos/1800min/20% dos minutos; finanças passagem>=3meses,índice>=60,folha/caixa saudáveis. Não dão bônus esportivo/financeiro secreto.

Auditoria financeira usa baseline de caixa/índice do ledger e consome deltas uma vez; separa saldo líquido, receitas automáticas e fluxo líquido de acordos herdados. Índice base50 + discricionário/escala×20 e, após mês observado, folha+8/-15 e caixa+5/-15; escala=max(100mil,|caixa inicial|,limite folha×3), clamp0..100. Não certifica causalidade econômica perfeita. Salário do treinador ativo é lançamento wages separado coach-wages:AAAA-MM:clube, idempotente; sem multa inventada/cobrança retroativa na lacuna anual.

Diretoria<20 abre ultimato; recuperação>=20 limpa, três partidas próprias posteriores ainda críticas demitem. Torcida sozinha não demite. Saída explícita encerra passagem, humano clubId:null, IA interina assume, abre vaga real e resolve jovens pendentes para IA. Propostas não assinadas do ex-gestor encerram; recebidas ao vendedor retornam à IA; termos assinados, reputação e comercial do clube persistem. Mercado novo grava buyerManagerId/sellerManagerId e notice.managerId para não transmitir negociação privada do antecessor ao sucessor. Avisos profissionais são por managerId e não aceitam reconhecimento genérico.

Vagas iniciais são minoria determinística, incluindo menor nível disponível; interino possui perfil e joga. Após28dias sem humano, IA do pool assume. Candidatura responde seeded1–3dias; oferta dura7dias e congela salário/vigência. Convites têm oportunidade diária1/7 e intervalo mínimo14dias, uma oferta pendente por gestor. Score de emprego=reputação+min(12,soma prestígio títulos/250)+0,12×(índice financeiro observado-50); mínimo geral=max(16,rep clube-15), menor faixa real (<65,até3pontos da menor) permite16. Aceite exige desemprego explícito, vaga ainda aberta e nenhum outro humano; concorrência encerra ofertas obsoletas atomicamente. Recusa permitida empregado. Mudança de ano envelhece/processa contratos uma vez e preserva histórico.

Pausa global identifica gestor: profissional notice/emprego ou negociação humana acionável (counter,human_seller,melhoria de auction ainda válida), além de jogo de qualquer empregado. Desempregado sem decisão não trava tempo; com todos desempregados IA resolve jogos até proposta/fim. Reconhecimento informativo nunca aceita emprego nem pula negociação obrigatória. Estado canônico permanece calendar, projeções Career/DetailedCareer null quando sem clube. App exibe tema neutro, perfil/vagas e calendário/tabelas/resultados reais, save/load continuam; gestão do ex-clube desaparece. Painel no Dashboard empregado usa mesmas superfícies/tema, sem CSS legado ou redesign. Campo52/48/banco e Dia de Jogo fullscreen preservados.

Limites: contratos de técnicos e coeficientes originais/provisórios; especialidades não reescrevem automaticamente filosofia/skill. Sem rescissão onerosa, agente de treinador, LAN/lobby ou drag-and-drop. Replay síncrono crescente/32MiB/20mil transições por temporada e ano3000 permanecem. Validação local atual: check299/298PASS/1skip opcional,36focados grade/perfis/IA e15integração, Edge novo2/2PASS, completo dev27/27/produção27/27 e smoke HTML1/1PASS. Revisão auxiliar não concluiu por indisponibilidade, não é evidência de aprovação.

### 10.9 Staff nomeado e lesões staff-injuries-1 (validado localmente em18/12/2026, calibração provisória)

Extensão inclusiva de manager-career-1 habilitada somente nas novas carreiras React. `CalendarCareer.staff` e `medical` são opcionais; saves anteriores não recebem campos, folha, RNG ou migração. [staff.ts](src/domain/staff.ts), [injuries.ts](src/domain/injuries.ts) e [assistantAdvice.ts](src/domain/assistantAdvice.ts) são domínio TypeScript puro. Identidades são sintéticas, seeded e vinculadas ao clube/atleta, não ao treinador.

Cada clube inicia com auxiliar técnico (leituraTatica/gestaoElenco/treinoTatico), chefe de observação (avaliacaoPotencial/avaliacaoAtual/redeRecrutamento), médico-chefe (prevencao/recuperacao/diagnostico) e preparador físico (condicionamento/recuperacaoFisica/controleCarga), atributos1..99, idade/nacionalidade, salário/vigência/multa. Pool inicial oferece três níveis por cargo; contratar exige vaga e autoridade atual, renovar estende vigência e dispensar paga multa assinada. Termos congelados e histórico não são reprecificados. Luvas são um salário ofertado e multa três salários, explícitos na confirmação; provisórios. Caixa reserva compromissos de mercado e uma folha. IA repõe no máximo uma vaga por clube/data se puder pagar. Virada envelhece/processa expirações uma vez, sem salários retroativos no intervalo anual; saída do treinador não move comissão. Folha de staff soma à entrada existente `wages:AAAA-MM:clube`, breakdown players/staff; treinador continua em coach-wages separado. Luvas/multas têm IDs/contrato/autoria auditáveis no ledger v4.

Auxiliar projeta até três alertas priorizados e mudanças exatas individuais; aplicar recomputa o conselho/fingerprint e recusa obsolescência/ator inválido. Analisa força defensiva esquerda/centro/direita do provável XI elegível por grade/atributos/energia, não pelo nome/reputação do rival. Previsão de estilo usa hash isolado, erro30/15/2% por leitura<60/<85/>=85, sem ler RNG futuro. Gestão>=60 percebe inquietação inicial por minutos; abaixo disso identifica insatisfação/pedido formal, sem alterar satisfação. Treino tático e condicionamento aumentam só a contribuição de treino até12%; condicionamento limita também declínio físico pela mesma fração, sem rejuvenescimento. Recuperação física aumenta recuperação de energia até15%; controleCarga reduz moderadamente custo de intensidade elevada e risco. Base anual recebe bônus limitados qualidade<=4/potencial<=1, e estimativa de potencial em faixa, não certeza. Cargo vago não concede bônus.

Toda lesão nasce de rolagem determinística por contato/esforço de partida ou treino diário, sem quota/contador/pity/garantia anual. Coeficientes provisórios: base contato0,025, esforço/minuto0,00006, treino/dia0,0003; risco limitado0,35, crescente com exaustão/pouco descanso/idade/intensidade/histórico/sacrifício. Prevenção/recuperação/controleCarga reduzem de modo limitado, nunca zeram a possibilidade. Severidade condicional0,84/0,145/0,0146/0,0004 para minor2–6/moderate14–35/serious60–120/severe210–330dias antes de redução médica<=15%. Grave é rara e positiva, não garantida. Histórico registra identidade/causa/datas/recorrência e alta automática. Diagnóstico determina largura da previsão; UI não expõe data interna como certeza.

`out` impede participação; `doubtful` permite somente sacrifício confirmado por gestor/clube/próxima fixture. Permissão persiste ao virar dias e termina após esse jogo/alta/saída/novo afastamento ou saída do gestor. Últimos2–4dias formam transição proporcional (lesão curta pode ter menos). Sacrifício reduz atributos físicos×0,88 UMA vez em energy.ts e eleva risco/recorrência; tactics.ts não recebe penalidade médica. Treino normal não ocorre durante out; descanso e recuperação diária continuam. Lacuna anual avança alta por datas sem inventar treino/jogos. Mercado IA recebe afastamentos reais>=60dias para reposição e exclui lesionados como reforço disponível. Ausência médica protege satisfação inclusive lesão com minutos parciais, preservando minutos reais.

Motor attributes-1 retira lesionado incapaz imediatamente, guardando injuredSlot/substitutionPending sem cartão/suspensão. Troca médica conta no limite5, exige banco elegível/energia>0/GK compatível e conserva energia. IA troca no mesmo minuto se possível; sem troca/reserva segue com menos1. Helpers de CalendarMatchday pausam globalmente para humano; Simular restante também para, sem atravessar a decisão. Trocar ou continuar explicitamente com menos1 resolve o alerta. Replay usa comandos/minutos reais, não timer/pausa visual. Evento injury permanece objeto não compactado; detailedSave/tuplas históricas intocados. Save parcial ao vivo continua indisponível.

UI: nova aba Comissão Técnica / Staff, contratos com confirmação e barras reais; painel de conselhos no Clube e acesso no elenco; indicador discreto no ao vivo. Elenco recolhido mostra só ícone médico; previsão e Escalar no sacrifício ficam na expansão. Banner médico bloqueia avanço até decisão e oferece substituição legítima/continuar com menos1. Mesmos temas, cores de clube, layout52/48 e Dia de Jogo fullscreen; theme.css recebeu exclusivamente classes aditivas staff-/assistant-, regras anteriores e clubTheme.ts intactos.

Verificações intermediárias efetivas: probabilidade8/8, contratos5/5, motor médico12/12 e regressão reativa13/13; integração final16/16+auxiliar10/10 (26/26,10,18s), regressões v4 anteriores33/33; tipagem aprovada. Hashes antigos sem contexto médico preservados nos seis cenários informados pelo teste do motor. Inspeção direta dev claro/escuro/375px sem overflow e sem sombras. Check estável350casos/349PASS/1ZIP opcional ignorado e build aprovados; Edge novo5/5dev e completo28/32dev identificou dois gates UI de contratos sem a marca nova, corrigidos com repetição de mercado1/1PASS. Três cenários antigos foram adaptados às decisões médicas/summary reais (repetição afetada6/6PASS); produção focada staff+mercado6/6PASS. Edge completo produção31/32PASS: único cenário modern-ui encontrou pausa médica real aos81min e foi adaptado para resolver a decisão antes das assertions de resumo/classificação; sem alteração de runtime. Repetição desse teste produção1/1PASS14,5s e tipagem aprovadas (32cenários cobertos entre execuções, não bateria única32/32). Edge completo dev32/32PASS5,5min. Check pós-reparo aprovado350casos/349PASS/0falhas/1ZIP opcional ignorado (641,07s), tipagem/build aprovados. Repetição completa produção32/32PASS3,0min. Validação encerrada; resultados e limites finais em PROGRESSO.md. Sem calibração definitiva, scouting externo, validação física de celular ou publicação.

### 10.10 Competições globais global-competitions-1 (validado localmente em18/12/2026; formatos provisórios)

Novas carreiras React usam marca inclusiva global-competitions-1; API sem marca e savesv4 anteriores mantêm os caminhos históricos sem migração. Origem guarda somente competições fornecidas; geradas ficam em global.competitions e, após virada, no conjunto atual seasonState.competitions. Replay reconstrói seleção/sorteio/agenda/resultados/convocações por transições reais. Matrizes disciplinares do novo global limitam-se aos participantes do torneio, com inclusão preguiçosa para transferidos, preservando matriz histórica dos modos anteriores.

Grupos têm quatro equipes, turno/returno por padrão em clubes e turno único em seleções; avançam1ou2 configurados. Chave usa byes reais para números não potência de2, agregado sem gol fora e penalties na última perna, fora dos gols/artilharia. UEFA36 usa quatro potes9, oito adversários distintos (dois/pote), quatro mandos/visitas, sorteio seeded; top8 direto às oitavas,9–24 em playoffs ida/volta e chave fixa. Sorteio usa grafo circulante e fatoração fixa verificada dos índices, com permutações seeded dentro dos potes e custo limitado, sem busca combinatória na thread da UI. Helpers de classificação filtram apenas a fase adequada, sem misturar mata-mata à tabela.

Geração usa clubes/países efetivamente carregados e confederação explícita, sem inventar participantes: Libertadores850/Sul720; Champions920/Europa760; AFC/CAF/CONCACAF850. Maior bloco viável4/8/16/24/32 para grupos; UEFA36 quando disponível; menos4 omite. Principal/secundária são disjuntas. Primeiro ano usa reputação fonte/ID; seguintes priorizam campeões de copa/continental e campanhas reais da liga, preenchendo com reputação/ID. Pacotes históricos sem format continuam sendo liga padrão: podem compartilhar clubes com torneios gerados, mas nunca com uma segunda liga doméstica; compartilhamento manual sem formato explícito continua recusado. Intercontinental950 tem campeões continentais anteriores deduplicados; Supermundial1000 usa ciclo provisório2029+4n e participantes disponíveis, não regulamento oficial. Janelas FIFA provisórias recorrentes03/20–31,06/01–15,09/01–14,10/01–14,11/08–21. Agenda global padrão desloca conflitos deterministicamente; datas explícitas continuam estritas. Limite160competições/64participantes, ano3000/32MiB/20miltransições mantido; suporte mundial dentro do envelope ainda não certificado.

Seleções são identidades IA sem propriedade de atletas: viabilidade>=18ativos/2GK da nacionalidade real; convocação26/3GK ou<=25/2GK com adaptação18–22 em universo pequeno. Fit preferido; out excluído e doubtful somente por necessidade real. Janela mantém onInternationalDuty; clube exclui convocados e adia jogo quando convocações+out+suspensões deixam<1GKou<10linha, registrando aviso humano. Motor attributes-1 usa energia/saúde persistentes, estatísticas internacionais separadas e mesmos IDs/clubId reais. Sem treino de clube durante duty; uma recuperação diária compartilhada. Eliminatórias/amistosos/finais adaptados à disponibilidade; Mundo em ano%4=2 e Euro/Copa em ano%4=0. Falta efetiva de atletas pode cancelar competição adaptada sem placar/campeão inventados, com auditoria cancellations; apresentação desse cancelamento na UI permanece limitada.

Desempenho real internacional entra nos acumuladores anuais/prêmios sem contar como presença ou denominador de liga. Prestígio continental>=750 permite crescimento à Elite; deduplicação Intercontinental/Dérbi/Challenger preservada. Codec aplica packing aos dois conjuntos de resultados e expansão a internacional.results por meio do envelope completo, comparando o estado final reexecutado. UI oferece Continentais/Seleções, grupos/potes/top8/playoffs/chave/placares/pênaltis, convocação real e badge Convocado; Dashboard mostra adiamentos do clube. Sem redesign/alterar regras CSS antigas. Verificação final pós-reparos: check407casos/405PASS/0falhas/2ZIPs externos opcionais ignorados, tipos/build aprovados; Edge completo39/39dev e39/39produção,24/24focados de competição/replay e smoke HTML1/1PASS. Inspeção produção claro/escuro375px sem overflow/sem sombras, console e rede sem erros; viewport restaurado. Novas fases globais respeitam a conclusão real após adiamento, evitam fixtures ocupadas e reservas de outros torneios; regressão do último jogo de grupo na data original do mata-mata passou. Desempenho/envelope do universo completo permanecem não certificados; não declarar calibração ou publicação.

### 10.11 Calibração/performance (parcial, não ativado;18/12/2026)

A solicitação calibration-performance-1 ainda não foi ativada nem adicionada aos contratos. Global-competitions-1 teve os19diagnósticos corrigidos e validação local encerrada conforme §10.10; não há Worker/checkpoints/telemetria enxuta ou nova política de IA certificada. Bateria3×35temporadas não iniciada, sem coeficientes reajustados ou métricas presumidas.

Infraestrutura isolada em src/utils/autosave.ts oferece armazenamento IndexedDB nativo com main/backup, transação atômica confirmada em oncomplete, fila por instância na mesma aba, validação por codec fornecido, fallback de leitura para backup e indisponibilidade sem throw para o consumidor. Partida ativa OU pausada impede encode e acesso ao armazenamento. Payload máximo32MiB, horário local externo ao domínio. Nenhuma API de navegador foi inserida em src/domain. Ainda não ligada a encodeCareerSave/decodeCareerSave, useCareerController, ClubPicker ou TopBar; não existe botão Continuar Carreira produtivo. Escritas entre abas distintas não têm bloqueio mútuo adicional. Testes sintéticos7/7 e tipagem estrita isolada aprovados; não são evidência de IndexedDB real/browser ou de um autosave integrado. Seções11/12 mantêm os fluxos efetivamente existentes; §14.3 não recebe aprovação de nova bateria inexistente.

### 10.12 ux-stadium-setpieces-1 (validado localmente;18/12/2026)

Base `eca411f`, nova marca inclusiva estende global-competitions-1 sem migrar saves anteriores. Marco 1 aprovado antes da UI: check428casos/426PASS/0falhas/2ZIPs opcionais ignorados,tipagem/build aprovados;21/21focados e24/24complementares do motor/compatibilidade. Marco 2 validado: check final428casos/426PASS/0falhas/2ZIPs opcionais ignorados,tipagem/build e Edge43/43dev/produção aprovados. `managerStates.setPieceTakers` guarda preferências penalty/freeKick/corner por ID ou null para automático. Transição pré-jogo própria valida autoridade e vínculo; a preferência não obriga o atleta a estar disponível. Se o ID deixou o elenco, o motor conserva fallback automático; ao editar um seletor, a UI descarta outras preferências obsoletas antes de enviar o comando, sem apagar escolhas válidas. Contexto explícito de partida ativa a escolha manual somente se estiver playing, com fallback histórico quando ausente. Decisão ao vivo usa o comando tático existente com campo opcional setPieceTakers (auditado e gated), evitando ampliar a união de comandos dos motores protegidos. Commit atômico conserva as preferências finais; replay v4 reexecuta-as. Shootout prioriza o batedor manual elegível sem alterar ordenação dos demais.

`stadiumProjects` existe somente na nova marca. Obras pequena/média/grande oferecem +2500/+5000/+10000 lugares e 90/150/240 dias civis, truncando pelo teto vigente, mínimo +1000. Tetos por reputação viva <35:32000,35–54:50000,55–74:68000,>=75:80000; origem acima80000 é preservada sem nova ampliação. Assento custa round(350+capacidade/80000*650), grande tem desconto5%; débito stadium é integral no início com gestor/projeto e reserva de compromissos de mercado mais uma folha mensal de atletas/staff/treinador. Máximo uma obra ativa, sem crédito bancário nem IA construtora neste incremento. Capacidade atual permanece100% durante obra. Conclusão diária ou na lacuna anual usa alvo contratado, sem repricing se a reputação mudar; completedDate é a data contratual e ledger registra a data efetiva de processamento. Setter técnico histórico permanece nos modos anteriores e é bloqueado na marca nova. Replay integral rejeita custo/prazo/capacidade/autoria adulterados. Sem RNG ou I/O no domínio. Dois marcos validados sequencialmente conforme PROGRESSO.md; publicação não efetuada.

## 11. Persistência e validação

### 11.1 Estado em memória e exportação manual

Não há localStorage, IndexedDB, banco, backend ou autosave no fluxo implementado. Download usa Blob/object URL e input de arquivo lê JSON. Disparar download limpa `dirty` com mensagem para conferir o arquivo; não prova que o usuário concluiu a gravação no disco. `beforeunload` avisa quando há estado sujo/sessão, sujeito à política do navegador; não salva nada.

Apenas carreira fora de sessão é exportável, inclusive CalendarCareer profissional sem clube. Sessão, RNG parcial, timer, velocidade, seleção de tela, filtros, mensagens e `lastRound` não são salvos. Snapshots de partida são serializáveis para uso interno/testes, mas não existe importação pública de partida parcial.

### 11.2 Codecs e limites

- [save.ts](src/domain/save.ts): `decodeCareerSave`/`encodeCareerSave` despacham pela versão. Limite de entrada unificada 32 MiB UTF-8 antes do parse; sem migração automática ou consulta ao dataset local.
- [classicSave.ts](src/domain/classicSave.ts): `decodeSave`/`encodeSave`, schema 1/mvp-1, limite 8 MiB. Valida tipos/faixas, IDs únicos, clube de cada jogador, elencos viáveis, escalação, calendário canônico completo e resultados exatamente anteriores à rodada corrente; confere seed/eventos/estatísticas.
- [detailedSave.ts](src/domain/detailedSave.ts): `decodeDetailedSave`/`encodeDetailedSave`, schema2/3/detailed-1, limite32MiB. Origem antiga passa por codec clássico; origem moderna é validada por competição/calendário e reutiliza validação clássica de clubes/jogadores sem reduzir mundo a uma liga.
- [calendarSave.ts](src/domain/calendarSave.ts): `encodeCalendarSave`/`decodeCalendarSave`, schema4/calendar-1, até32MiB. Valida origem, metadados de competição e transições e reexecuta toda a linha do tempo, inclusive partidas/RNG/comandos, treinos, disciplina, compras e economia. Compara o estado final integral, não só saldo/estatísticas. IDs derivados de fixtures nas decisões aceitam até512; o limite histórico200 dos codecs antigos não é aplicado às novas fixtures.
- Mercado v4 registra marketOffer/marketRespond/marketListing/marketOption e lotes opcionais marketDeals na transição cronológica que assina. Replay confere o encadeamento reconstruído, aplica termos assinados registrados e compara transição/estado/ledger completos; novas avaliações não reprecificam contratos existentes. Avanços automáticos não criam uma transição por decisão IA. Limites20000por temporada/32MiB mantidos, custo síncrono crescente.
- manager-career-1 acrescenta schemas gridFormation/anchors/moveSlot e transições managerResign/managerApply/managerOffer/managerAck. Replay reconstrói perfis, contratos congelados, decisões IA, passagens, desemprego, títulos e folha e compara estado integral; adulteração/ator do ex-clube/duplo aceite são recusados.
- staff-injuries-1 acrescenta staffHire/staffRenew/staffDismiss/sacrifice/assistantSuggestion; replay reconstrói contratos/folha/efeitos/saúde/recuperação e decisões médicas registradas, compara transições e estado integral. Permissão médica usa fixture, não expiração por data.
- Encoders validam o próprio texto com decoder antes de devolvê-lo. Ser TypeScript válido não basta para ser um save aceito.

Schema de save não é simplesmente a interface TypeScript. Por exemplo, a camada mutável de atributos fica no mapa detalhado dedicado, não inserida na origem v1. Nem todo objeto Zod é `.strict()`: campos desconhecidos podem ser descartados em algumas partes; estruturas próprias de atributos/packing são estritas. Não prometer rejeição universal de qualquer chave extra.

A extensão season-transition-1 mantém envelopev4 e adiciona transições nextSeason/promoteYouth/releaseYouth. CalendarSave reexecuta desde a origem, reconstruindo inclusive as temporadas arquivadas, retiradas e base, e compara histórico/elencos/ledger finais. O limite de20000transições passa a ser por temporada, não um teto vitalício. O limite32MiB permanece; arquivar evita acumular eventos/minuto, não elimina crescimento de placares, histórico, ledger e comandos. Codecs modernSave(v3)/detailedSave(v2/v3) não foram modificados neste incremento.

### 11.3 Validação detalhada relacional

O decoder verifica, entre outras relações:

1. IDs de `players` exatamente iguais aos da origem; `attributeDevelopment` presente/coerente somente com `attributes-1`; gestão presente exatamente em v3.
2. Foco e 18 chaves válidos, atributos 1–99 com até seis decimais, deltas limitados e precisão correta, overallDelta inteiro; mapa sem atletas extras/faltantes.
3. Migração/rodada/descanso temporalmente coerentes; lineup com onze distintos do clube atual e GK no gol. Suspensão pode existir na seleção salva: início é outra validação.
4. Ledger antigo reexecuta compras históricas; ledger moderno intercala lançamentos econômicos de round,compras e estado dinâmico em ordem temporal, compara baseline/final/IDs/montantes e valida ator. Não aceita stripping da arquitetura/economia nova como save antigo. Totais de notas recalculados.
5. Resultados exatamente nos fixtures entre origem e rodada atual, sem buracos/extras, seeds corretas e participantes pertencentes aos clubes **na rodada histórica**.
6. Eventos com IDs únicos, ordem cronológica, jogador/equipe corretos, campos compatíveis com tipo/modelo; estatísticas, gols/assistências/cartões conciliados.
7. Nos modelos causais: sequência/setor/fase, criação por passe real, finalização em contexto válido, assistência do criador, cartões vinculados ao infrator da falta e cobranças especiais ligadas à falta/reinício apropriados.
8. Momentum aponta eventos reais do minuto; notas/MVP têm participantes/faixas coerentes e MVP com maior nota.

A validação v2/v3 é forte em **consistência**, não uma assinatura anti-cheat. Nesses formatos não reexecuta toda a partida pelo RNG para autenticar o placar; não reconstitui integralmente energia, suspensão/ciclo, notas, valores numéricos de momentum ou evolução histórica. Proveniência `source.sha256` tem formato verificado, mas não é checksum do save nem assinatura; carregar não exige o ZIP original nem atualiza a carreira pelo dataset instalado.

### 11.4 Packing sem perda

`packEvents`/`unpackEvents` compactam transporte de circulação em `events-1`/`attributes-1`: recovery/pass/progression/turnover viram tuplas com índice original e dicionários de strings. Eventos decisivos continuam legíveis como objetos. Tuplas conservam campos necessários e a ordem; não é gzip, descarte de passes ou reconstrução de estatísticas fictícias.

A expansão acontece **antes** do schema/validação relacional. Dicionários/índices/colisões/modelos são verificados. Há limite agregado de 600.000 eventos expandidos no transporte empacotado e 100 MiB da representação JSON dos eventos expandidos; entrada permanece até 32 MiB. Esses limites não constituem prova de uso máximo de RAM/tempo. Modelo legacy não ganha esse packing causal.

### 11.5 Projeção não é arquivo de save

[careerView.ts](src/domain/careerView.ts) produz uma visão no formato `Career` para telas comuns, com clubes atuais e resumo dos resultados detalhados. Perde campos detalhados e pode representar minutos/gols incompatíveis com v1. **Nunca exportar `careerView(detailed)` como save clássico.** O controlador exporta `calendar ?? detailed ?? career` pelo codec correto. `calendarCareerView` e `calendarDetailedView` são adaptadores somente de leitura: o segundo usa shape detalhado para componentes e projeta suspensão da próxima competição; nunca é salvo nem passado a redutores v3.

Projeções são leitura por convenção, não deep clones garantidos nem árvores congeladas em runtime. Não mutar seus objetos achando que a origem está isolada em todos os níveis. `origin` também é imutável por disciplina de uso/cópia, não por `Object.freeze` global.

## 12. Interface e controlador

Marco modular A em18/12/2026 acrescenta seletor de países/presets/filtros exclusivamente antes da nova carreira, conservando tema/CSS e importação de save autocontido. Catálogo múltiplo não baixa pacotes antes da escolha; catálogo único permanece automático. Marco A aprovado377casos/375PASS/2ZIPs opcionais ignorados, tipagem/build e Edge37/37dev/produção; realZIP11/11 separado. Não ativa continentais/seleções; o marco B começa somente após esse fechamento.

Revisão visual anterior em17/12/2026,base795d3ea: somente composição React/CSS e testes UI. Living-club-1 acrescentou os dados/controles de10.6; mercado acrescenta domínio/controlador e componentes de10.7, manager-career-1 acrescenta grade e painel profissional de10.8, e staff-injuries-1 acrescenta comissão/conselhos/gaveta e pausa médica de10.9 sem redesign. Verificações finais são registradas em PROGRESSO.md; evidências anteriores abaixo são históricas.

Marco 2 ux-stadium-setpieces-1 implementado após gate aprovado do domínio: shell edge-to-edge, topo compacto com reputação/aprovações, faixa de status condicional, escolhas de cobradores/estádio, paginação50 e arraste pré-jogo/ao vivo. Edge completo43/43dev7,1min e43/43produção5,5min aprovados nas fontes congeladas; check integral final428casos/426PASS/0falhas/2ZIPs opcionais ignorados994,16s, tipagem/build aprovados após correção apenas da data de fixture ZIP sintética. Fechamento/limitações em PROGRESSO.md.

### 12.1 Composição e estado canônico

[App.tsx](src/App.tsx) carrega e valida os pacotes locais antes de montar a carreira; só então instancia [useCareerController](src/hooks/useCareerController.ts) e compõe moldura/telas. Não há router por URL, provider remoto ou recuperação automática de carreira no bootstrap.

O controlador usa reducer com `career`, `detailed`, `calendar`, `calendarAdvancing`, sessões clássica/detalhada, `lastRound`, velocidade, pausa, dirty, busy, status e erro. Quando calendário está ativo, **`calendar` é canônico**, detailed permanece null no estado e os componentes recebem projeções. Nos formatos anteriores, quando detalhado está ativo, **`detailed` é canônico** e `careerView` fornece `career` projetada para o treinador solo. `displayDetailed` adapta tática/foco do managerState para controles antigos e nunca é exportado. No moderno, setters explícitos alteram managerState, não a origem. Alterar escalação por tela comum chama setter do treinador moderno (ou copia lineup no legado), nunca sobrescreve origem com a projeção.

`active` significa existir sessão, **inclusive pausada**, ou estar avançando o calendário. O avanço visual usa ticks de40ms que chamam um redutor diário; pausa ao encontrar jogo humano/decisão/fim. Não é timer esportivo nem relógio de parede. Sessão, RNG, timer, pausa, velocidade e snapshot final pertencem ao controlador, não à tela Rodada. A UI moderna retira completamente a moldura e a navegação de gestão durante a sessão, inclusive pausada; estado/timer continuam no controlador. Erro de domínio preserva estado pré-ação, pausa e apresenta mensagem central; não aplica metade do commit.

O timer dispara um tick por intervalo: 1000ms (1x),500ms (2x),250ms (4x),125ms (8x). Não há catch-up de tempo de parede nem promessa de cadência exata sob throttling do navegador. Rápido executa sincronamente na main thread, sem Web Worker; a velocidade não entra no cálculo esportivo.

### 12.2 Telas reais

| Tela/arquivo | Conteúdo e operações |
|---|---|
| [ClubPickerScreen](src/screens/ClubPickerScreen.tsx) | Busca de clubes sem acentos, seleção por radio, força simulada e criação da carreira |
| [DashboardScreen](src/screens/DashboardScreen.tsx) | Estádio/capacidade, próximos confrontos, último resultado e acesso ao elenco; resumo detalhado real com placar/competição/autores/posse/chutes/xG e detalhes recolhíveis; fallback clássico |
| [SquadTacticsScreen](src/screens/SquadTacticsScreen.tsx) | Elenco ordenável com múltiplas expansões simultâneas, energia/atributos reais, campo de onze slots conforme formação e banco derivado da escalação; autoescalação, controles táticos, ficha completa e treino preservados |
| [LiveRoundScreen](src/screens/LiveRoundScreen.tsx) | Rodada clássica, placares simultâneos, pausa/passo/finalização, resumo de gols/chutes; sem central detalhada |
| [DetailedLiveRoundScreen](src/screens/DetailedLiveRoundScreen.tsx) | Central com placar/relógio, velocidades, campo, técnico, estatísticas, feed, momentum, tabela projetada e pós-jogo |
| [CalendarCompetitionsScreen](src/screens/CalendarCompetitionsScreen.tsx) | v4 seletor de liga/copa, tabela, chaveamento, datas/resultados, pênaltis, detalhes e aba Histórico de Temporadas |
| [YouthIntakePanel](src/screens/YouthIntakePanel.tsx) | Leva pendente com potencial estimado, Promover/Dispensar, comandos puros no controlador |
| [CompetitionsScreen](src/screens/CompetitionsScreen.tsx) | Classificação, rodadas/resultados, artilharia/líderes e ficha de clube; só competições carregadas |
| [MarketScreen](src/screens/MarketScreen.tsx) | Finanças/comercial e mercado histórico; novos contratos via MarketContractsPanel, empréstimos/listagens/propostas privadas em10.7 |
| [ManagerCareerPanel](src/components/ManagerCareerPanel.tsx) | Perfil/histórico/auditoria/especialidades, demissão/vagas/candidatura/propostas/avisos privados em10.8 |

Navegação real: Clube, Elenco & Tática, Campeonatos & Ligas, Mercado e Finanças. Não existe aba Rodada/Ao Vivo: a ação contextual do topo abre o dia de jogo dedicado. Finanças reutiliza o componente Mercado, com apresentação separada; na extensão living-club-1 também apresenta ofertas, ingresso e estratégia de sócio, comandando o estado canônico v4. Em ux-stadium-setpieces-1, ingresso e estádio ficam em cartões adjacentes no desktop; estádio mostra capacidade/tetos, três portes ajustados, custo/prazo, confirmação, progresso por datas e conclusão. O cartão Próximo Confronto do Elenco concentra os dados sem repetir o banner superior; confiança só aparece com diretoria real e preparo só com energia detalhada. O pacote padrão contém uma competição; a tela deriva visões por competição das listas modernas e filtra clubes/fixtures/estatísticas. Ligas disjuntas carregadas podem ser consultadas. Não é editor/download de ligas. CalendarCompetitionsScreen oferece seletor, tabela de liga, chave/fases de copa e resultados com pênaltis separados; clubes podem ter partidas em vários torneios conforme o pacote. Consultas anteriores/líderes/ficha de clube permanecem no caminho v1/v2/v3.

No encerramento v4 o painel persistente mostra Avançar para Temporada ANO+1, com confirmação explícita; limpa lastRound ao virar e retorna ao clube. Leva pendente permanece visível e decisões ficam bloqueadas durante sessão/avanço. Dispensar pede confirmação. Leva da Base recebe as superfícies e controles do tema compartilhado; comandos Promover/Dispensar permanecem os mesmos.

### 12.3 Ciclo de vida das telas

Dashboard, Elenco e Rodada são montados condicionalmente: saindo, perdem seleções/subabas locais, mas não a sessão central. Competições e Mercado ficam montados com `hidden`, preservando filtros/ordenação/fichas entre abas. A key das telas persistentes inclui contador de substituição da carreira, seed e clube; criar/importar outra carreira, mesmo do mesmo clube/seed, remonta as consultas. FinanceView retorna ao padrão nessa substituição. Filtros continuam locais, não salvos no JSON.

### 12.4 Central detalhada e componentes

- [MatchScoreboard](src/components/detailed/MatchScoreboard.tsx): nomes/escudos, gols/autores, relógio com acréscimos e progresso.
- [MatchPitch](src/components/detailed/MatchPitch.tsx): campo único com as duas equipes, posições **fixas por slot/formação**, espelhamento, energia/notas e marcas reais. Número é vaga, não número oficial de camisa. Arraste nativo próprio admite reserva↔titular, movimento para âncora livre e troca de âncoras ocupadas válidas; oponentes são consulta. O ghost é nativo do navegador; o alvo de substituição mostra badge fora do fluxo para não mover o campo. Mensagens anteriores permanecem durante o gesto, evitando deslocamento da geometria de drop. Sem bola móvel, tracking ou física.
- [LiveDecisions](src/components/detailed/LiveDecisions.tsx): mentalidade/estilo/formação, duas seleções para troca rápida e formulário alternativo. Comanda sempre o clube próprio, mesmo consultando jogo de outra equipe. Decisão aceita pausa a rodada atomicamente para revisão. Espaço pausa/retoma e teclas1/2/3/4 selecionam1x/2x/4x/8x fora de controles editáveis/botões/links; pausa médica bloqueia retomada. Preferências de cobradores aparecem somente no contexto novo, com alternativa automática.
- [TacticsControls](src/components/detailed/TacticsControls.tsx): inputs controlados e opções validadas; pré-jogo e técnico ao vivo usam caminhos diferentes.
- [LiveMatchStats](src/components/detailed/LiveMatchStats.tsx): posse, chutes/alvo/fora/bloqueios, recuperações altas, grandes chances/xG, bolas paradas/faltas/cartões/defesas/passes; barras e tabela alternativa.
- [LiveEventFeed](src/components/detailed/LiveEventFeed.tsx): eventos-chave reais, mais recentes primeiro e histórico com posição preservada; não mostra toda circulação nem inventa narração por RNG.
- [MomentumChart](src/components/MomentumChart.tsx): série real −100..100, positivo mandante, negativo visitante, marcadores e alternativa tabular. Não é probabilidade de gol.
- [RoundOverview](src/components/detailed/RoundOverview.tsx) e [liveStandings.ts](src/domain/liveStandings.ts): placares/tabela parcial com variação desde início da rodada, sem gravar estado definitivo por tick.
- [IndividualAttributes](src/components/detailed/IndividualAttributes.tsx): 18 valores, últimos deltas, overallDelta e sete avaliações posicionais; não cria novas posições na fonte.
- [DetailedMatchDetails](src/components/detailed/DetailedMatchDetails.tsx): revisão de resultados salvos com estatísticas, eventos, notas/MVP e fluxo. Ramo opcional com snapshot pode exibir dados adicionais, mas import não reconstrói ações completas da partida.
- [PlayerPitch](src/components/detailed/PlayerPitch.tsx) é representação alternativa por equipe no ramo opcional de detalhes; a central atual usa `MatchPitch`.

Ao concluir, `lastRound` mantém snapshot em memória para pós-jogo. Save conserva resultado/eventos/estatísticas/notas, não esse snapshot integral com ações e energias. Após recarregar/importar, histórico continua consultável, mas não há reconstrução de toda a ficha live.

### 12.5 Consultas de competição e mercado

Classificação mostra campanha e cinco últimos resultados; ranking esportivo é capturado antes de ordenação visual. Faixas de líder/top4/últimos4 são **ilustrativas**, sem executar vaga continental/acesso/rebaixamento. Rodadas exibem detalhes completos quando há `DetailedResult`, resumo clássico no restante.

Líderes da tela vêm de resultados concluídos, com deduplicação por fixture: gols, assistências conhecidas e média aritmética de notas disponíveis por aparição, sem ponderação por minutos (não guardados no resultado). Não inventa assistência/nota clássica. Clube apresentado é atual; não significa que todos os gols aconteceram nesse clube. O helper separado `topScorers` do domínio usa clube da origem; não confundir suas limitações com a consulta da tela.

Mercado exibe saldo,folha,reputação/capacidade dinâmicas e tabela do ledger com receitas/despesas/alterações de estado. Carreira antiga avisa ausência de cobranças retroativas. Também filtra nome, posição, faixas de idade/overall, titular/reserva/livre/observado, clube e tetos de valor/salário. Antes da gestão valores monetários não são apresentados como conhecidos. Ficha permite oferta/preview e confirmação de compra; com atributos ativos também inclui ficha de 18 valores. Dados são filtrados/ordenados globalmente em memória e paginados em50 atletas, com Anterior/Próxima e faixa X–Y/N. Mudança de filtro/ordenação/subaba reinicia a página. O mercado contratual filtra o registro antes de materializar atributos evoluídos somente da página atual/ficha selecionada; não significa memória constante ou certificação de hardware fraco. Sem virtualização ou serviço de scouting com informação incompleta.

### 12.6 Bloqueios e arquivos

| Operação | Durante sessão ativa/pausada |
|---|---|
| Consultar abas, resultados, mercado | Sem acesso pela UI dedicada durante jogo; domínio/controlador preservados |
| Observar jogador (gestão ativa) | Sem acesso pela UI dedicada durante jogo |
| Salvar/carregar/nova carreira | Bloqueado |
| Alterar escalação/tática de pré-jogo/foco | Bloqueado |
| Ativar motor/atributos/gestão | Bloqueado |
| Concluir compra | Bloqueado |
| Decisão tática/substituição ao vivo | Permitida pelo caminho próprio; pausa após aplicar |

`load` lê o arquivo assincronamente, valida antes de confirmar substituição, reconsulta estado corrente depois do await e não substitui sessão iniciada nesse intervalo. Arquivo inválido/cancelado preserva carreira. `newCareer` confirma abandono. Pausar não libera operações de arquivo/gestão que afetem a simulação.

### 12.7 Layout, componentes compartilhados e acessibilidade

- [TopBar](src/components/layout/TopBar.tsx), [NavBar](src/components/layout/NavBar.tsx), [StatusStrip](src/components/layout/StatusStrip.tsx), [RetroPanel](src/components/layout/RetroPanel.tsx): moldura edge-to-edge, identidade/reputação do clube, caixa/aprovações/data, arquivos e mensagens condicionais.
- [RetroTable](src/components/layout/RetroTable.tsx): colunas genéricas, ordenação estável local (asc/desc), dados numéricos/locale pt-BR, caption, `aria-sort` e rolagem própria. Filtros pertencem às telas, não à tabela.
- [ClubName](src/components/ClubName.tsx): nome/escudo com fallback; escudo aceito como data URI PNG, não URL externa arbitrária de save.
- [ClubQuickView](src/components/ClubQuickView.tsx): ficha não modal de clube/elenco, não tela financeira.
- [MatchDetails](src/components/MatchDetails.tsx): resumo clássico usado somente como fallback quando não há resultado detalhado.

[style.css](src/style.css) conserva entrada dos estilos de compatibilidade; [theme.css](src/styles/theme.css), importado por App, define a apresentação moderna. `retro90s.css`/`market.css` ficam na camada CSS `legacy`, evitando dependência da ordem de importação para prioridades do tema. Fontes locais Segoe UI/Arial, superfícies grafite/neutras ou claras, bordas sem sombras, sidebar estreita e divisão elenco/campo de aproximadamente52/48 no desktop; empilhamento e rolagem própria em375px. Standalone conserva CSS e composição próprios.

Tema escuro padrão e claro com alternador direto no topo; somente preferência visual `futbola-theme` em localStorage, com fallback se indisponível, nunca save/autosave. [clubTheme](src/utils/clubTheme.ts) calcula luminância/contraste para texto, borda e acento em branco/amarelo/preto e demais cores. Pacote atual não contém cores explícitas: identidade deriva por amostragem do PNG local do escudo, com fallback neutro; não é alegação de cor oficial. Nenhuma URL externa é requisitada pelo utilitário. Variáveis `--club-primary`/`--club-secondary`, texto e acento derivados ficam na moldura/campo, não tingem tabelas de dados. Reputação/diretoria/torcida, estrelas e termos comerciais só aparecem quando o estado living-club-1 existe; nenhum dado fictício é preenchido nos saves antigos.

Dia de jogo ocupa tela própria sem sidebar/arquivos/mercado/elenco/finanças; decisões humanas existentes continuam nos componentes ao vivo. Após fechar todos os jogos da sessão, resumo dedicado mostra placares finais, Ver Classificação no próprio contexto e Voltar ao Menu Principal; snapshot final continua só em memória. Não há novo commit/replay/persistência parcial.

Há skip-link, labels/fieldsets, foco visível, status/alertas, cabeçalhos ordenáveis, listas textuais do campo, progress de energia, alternativas tabulares e reduced-motion. Isso não equivale a auditoria WCAG ou teste com leitor de tela. Startup com pacote inválido mostra erro amigável/retry sem montar carreira parcialmente.

## 13. Fluxos integrados

### 13.1 Nova carreira e fluxo padrão detalhado

```text
ClubPicker.onStart(id)
 → controller.start: seed crypto + createCalendarCareer(dataset,id,seed,name,undefined,'staff-injuries-1')
 → CalendarCareer v4, attributes-1/calendar-ledger-1
 → Avançar Calendário: dias/treino/energia/folha, IA intermediária
 → pausa: jogo humano / evento de decisão / temporada concluída
 → startCalendarMatchday: todos jogos da data, cada fixture com RNG próprio
 → timer/decisões/finishRound → commitCalendarMatchday verificado por replay
 → resultados, chave, disciplina por competição, prêmios/bilheteria
 → encodeCareerSave → calendarSave v4 → download JSON manual
```

### 13.2 Ativação detalhada e individual

```text
confirmação da pessoa
 → migrateCareer: origin preservada, DetailedCareer events-1/v2
 → prepareNextRound: descanso uma vez por número de rodada
 → [opcional] activateIndividualAttributes: mapa atual + attributes-1
 → [independente/opcional] upgradeManagement: v3 + ledger/watchlist
 → currentClubs: origem + transferências + atributos atuais
 → careerView: resumo para telas comuns, NÃO um save v1
```

O fluxo de ativação acima é compatibilidade para carreiras antigas. Novas carreiras usam todos os recursos desde criação. Ativar gestão desde clássico passa primeiro pela migração detalhada; ativar atributos exige detalhado. Carregar v1/v2/v3 não executa essas ativações sozinho. Não há downgrade automático.

### 13.3 Rodada detalhada com decisão (v2/v3 preservado)

```text
controller: prepareNextRound → startRound
 → projeta clubes/energia, filtra suspensos, guarda fingerprint
 → fachada startDetailedMatch escolhe modelo
 → timer/passo → stepMinute das partidas ainda ativas
 → decisão do técnico → decideRound (managerId/clubId autorizado) → pauseRound
 → resume/finish usa o mesmo loop e RNG
 → todas finished → commitRound (validação integral da rodada)
 → resultados + disciplina/energia + evolução + notas + finanças/estado dinâmico + round+1
 → controller.completed: descanso idempotente, careerView,
                         limpa sessão, guarda lastRound em memória
 → UI habilita exportação pelo estado canônico detalhado
```

Não há resultados definitivos intermediários a serem revertidos: tabela ao vivo é projeção temporária. Minutos/nota usados em evolução vêm do snapshot final, não do texto da interface nem de expectativa aleatória.

### 13.4 Compra com impacto em campo e histórico

```text
Market: jogador projetado + preço-base → transferPreview
 → confirmação e finalizeTransfer(active=false,actor explícito)
 → append transfer + entradas/saídas auditáveis, origem intacta
 → currentClubs reconstrói propriedade
 → careerView mostra reforço → escalação própria pode escolhê-lo
 → próximo startRound usa novo elenco
 → save v3 moderno reexecuta ledger temporal e valida participantes por rodada histórica
```

Compra não altera jogos anteriores nem regenera ID de jogador. Desenvolvimento não altera retroativamente preço/interesse de compra assinada. Propriedade histórica é recuperável; atributos históricos completos não são.

### 13.5 Importação de save

```text
input File → limite de tamanho → file.text
 → decodeCareerSave (parse + despacho)
 → origem/calendário/ledger/eventos/mapas/estatísticas validados
 → confirmar substituição da carreira atual
 → reducer.replace (sem sessão ativa)
 → canônico v1 OU detailed + projeção OU calendar + projeções
 → navegação/consultas recalculadas; sem ativação de modelo novo
```

Dados do save são autocontidos; atualizar dataset local não atualiza silenciosamente uma carreira carregada. Chaves/shape não devem ser confiados apenas porque o arquivo termina em `.json`.

## 14. Testes e evidências

### 14.1 Mapa de testes existentes

| Área | Arquivos e contratos cobertos pelo código dos testes |
|---|---|
| Clássico/calendário/save | [game.test.ts](tests/game.test.ts), [match.test.ts](tests/match.test.ts), [round.test.ts](tests/round.test.ts); temporada, escalação, seeds, rápido/passos, snapshots/imutabilidade, commits inválidos |
| Compatibilidade histórica | [engine-baseline.ts](tests/helpers/engine-baseline.ts); hashes de 90 confrontos e saves clássicos capturados antes da extração |
| Pacotes/arquitetura/economia | [dataPackages.test.ts](tests/dataPackages.test.ts), [modern-domain.test.ts](tests/modern-domain.test.ts), [modern-season.test.ts](tests/modern-season.test.ts), [architecture.spec.ts](tests/browser/architecture.spec.ts); conflitos,erros,até4gestores,ligas disjuntas,byes,ledger/tampering,compatibilidade e relógio1x–8x |
| Calendário/competições v4 | [calendar-competitions.test.ts](tests/calendar-competitions.test.ts), [competition-rules.test.ts](tests/competition-rules.test.ts), [calendar-season.test.ts](tests/calendar-season.test.ts), [calendar.spec.ts](tests/browser/calendar.spec.ts); datas, duas divisões+copa, disciplina, descanso real, mensalidade, shootout, replay/tampering e UI |
| Virada consecutiva | [season-transition.test.ts](tests/season-transition.test.ts), [season-transition.spec.ts](tests/browser/season-transition.spec.ts): três temporadas com duas divisões+copa, dez temporadas compactas, idade/base/retirada/ledger/replay, UI de virada/histórico/base |
| Dados/importação | [importer.test.ts](tests/importer.test.ts); CSV e fonte real opcional, contratos/persistibilidade |
| Táticas/notas/detalhado | [tactics-ratings.test.ts](tests/tactics-ratings.test.ts), [detailed-engine.test.ts](tests/detailed-engine.test.ts), [matchEngine.test.ts](tests/matchEngine.test.ts) |
| Integração/descanso/temporada | [detailedIntegration.test.ts](tests/detailedIntegration.test.ts); 38 rodadas, estado projetado, migração e descanso |
| Saves causais/decisões | [causalSave.test.ts](tests/causalSave.test.ts), [detailedDecisionSave.test.ts](tests/detailedDecisionSave.test.ts); packing, adulterações, 101 decisões, assistência/cartão/reinícios |
| Gestão/tabela parcial | [management.test.ts](tests/management.test.ts), [liveStandings.test.ts](tests/liveStandings.test.ts); compra/ownership/ledger, compatibilidade e não duplicar projeções |
| Atributos/energia/treino | [attributes.test.ts](tests/attributes.test.ts), [energy.test.ts](tests/energy.test.ts), [development.test.ts](tests/development.test.ts) |
| Motor individual/reparos | [attributeMatchEngine.test.ts](tests/attributeMatchEngine.test.ts), [attributeReview.test.ts](tests/attributeReview.test.ts); duelos/causalidade/especialistas/energia/partição não gol |
| Integração individual | [attributeIntegration.test.ts](tests/attributeIntegration.test.ts); v2/v3, mapa, evolução única, economia preservada e temporada mista |
| Clube vivo | [reputation-stars-commercial.test.ts](tests/reputation-stars-commercial.test.ts), [living-club.spec.ts](tests/browser/living-club.spec.ts): prestígio/faixas/tetos/seca, estrelas/perda/mentoria, boicote/aprovações, replay comercial/termos/virada/multitorneio e controles/save/mobile |
| Competições globais/seleções | [continental-formats.test.ts](tests/continental-formats.test.ts), [continental-international.test.ts](tests/continental-international.test.ts), [national-teams.test.ts](tests/national-teams.test.ts), [continental-international.spec.ts](tests/browser/continental-international.spec.ts):36clubes/potes100seeds, grupos/byes/fallback, adoção de liga implícita histórica, adiamento/fases, nacionalidades/convocações/energia/saúde, replay/adulteração e UI real |
| Cobradores/estádio/UX | [setpiece-engine.test.ts](tests/setpiece-engine.test.ts), [stadium-setpieces.test.ts](tests/stadium-setpieces.test.ts), [calendar-setpiece-replay.test.ts](tests/calendar-setpiece-replay.test.ts), [stadium-setpieces-ux.spec.ts](tests/browser/stadium-setpieces-ux.spec.ts): hashes históricos, preferências/fallback sem RNG extra, autoria/folha/tetos/datas/virada/replay/adulteração, drag nativo, atalhos, paginação50, reset de carreira e375px nos dois temas |
| Autosave isolado | [calibration-worker-autosave.test.ts](tests/calibration-worker-autosave.test.ts):7unidades de armazenamento/backup/indisponibilidade/partida ativa; não testa Worker ou checkpoints apesar do nome do arquivo |
| UI real | [tests/browser](tests/browser); cenários clássicos/retrô/detalhados/central/gestão/atributos no Edge |
| HTML alternativo | [ui-smoke.test.cjs](tests/ui-smoke.test.cjs); DOM simulado, não navegador real |

O nome antigo de uma suíte não identifica necessariamente o algoritmo exercitado: `detailed-engine.test.ts` chama a fachada sem modelo e hoje recebe `events-1` por padrão. Para provar legacy, procurar marca/default de compatibilidade e asserções reais. Ler testes mostra intenção/cobertura, **não prova que passaram nesta máquina agora**.

### 14.2 Validação por incremento e histórico

Validação histórica do incremento anterior (multi-club-1), em16/12/2026: `npm run check` aprovado,168 casos/167 aprovados/zero falhas/1 ignorado (somente parsing do ZIP externo ausente), tipagem e build aprovados. Inclui temporada moderna completa38rodadas/380resultados,760folhas/380bilheterias/20prêmios, evolução e roundtrip de save<=32MiB. A mesma regressão moderna também passou isolada. Pacotes/arquitetura focados22/22. Smoke HTML1/1; `npm audit` sem vulnerabilidades conhecidas. Bundle React552,08kB (gzip164,86kB), sem dados embutidos; avisos de comentários Zod não bloqueantes.

Edge17/17 em desenvolvimento e17/17 em produção. A execução de produção ocorreu após os dois reparos finais da revisão (IDs derivados do ledger até512 e rejeição de IDs reservados de treinador), também cobertos pelos testes de domínio. Inspeção direta de produção concluiu rodada, habilitou Salvar e exibiu receitas/despesas;375px sem overflow,Tahoma e sem sombras,console sem erros/requisições falhas. Celular físico/outros navegadores/leitores de tela não testados. Consultar [PROGRESSO.md](PROGRESSO.md) para histórico das execuções e publicação. Referências legadas não foram executadas, saves pessoais não foram usados.

Calendário v4 em16/12/2026: npm run check192casos/191aprovados/zero falhas/1ZIP opcional ausente, tipagem/build aprovados. Inclui temporada20clubes/380partidas, folha mensal única, bilheteria/prêmios, origem imutável, evolução e roundtrip<=32MiB; duas divisões+copa sintéticas completas, pênaltis, disciplina e adulterações. Focados22/22, regressão finalIA1/1 e decisões2/2 aprovados; smoke HTML1/1 e audit0. Bundle600,11kB/gzip178,69kB, avisos Zod não bloqueantes. Browser final desenvolvimento19/19PASS e produção19/19PASS, sequenciais e sem edições de runtime concorrentes. Inspeção direta produção concluiu data de jogos, habilitou Salvar e exibiu extrato,375px sem overflow,Tahoma/sem sombras,console sem erros/requisições falhas. Validação deste incremento encerrada; situação de publicação registrada separadamente em PROGRESSO.md e na entrega. Passo0 anterior: base61b2e50 limpa/sincronizada e check167/zero falhas/1ZIP ausente.

Incremento de virada em17/12/2026: npm run check aprovado com196casos/195aprovados/zero falhas/1ignorado (ZIP externo opcional ausente), tipagem/build aprovados. Focados4/4: três temporadas completas com seis clubes/duas divisões+copa, dez temporadas compactas em mundo mínimo de dois clubes, datas e pirâmides inválidas; não é certificação de dez temporadas com vinte clubes. Novo navegador1/1 e repetição calendário+temporada4/4 aprovados. Cenário do relato manual do botão Avançar Calendário reproduzido com Corinthians: clique real01jan→17jan, Corinthians×Santos, zero dias e ações de jogo, sem erro de console; o bloqueio relatado não foi reproduzido, adicionada regressão específica. Edge completo desenvolvimento21/21PASS (~4,8min) e produção21/21PASS (~2,5min), sequenciais e sem edições de runtime concorrentes. Bundle613,92kB/gzip182,91kB, avisos Zod não bloqueantes. Nenhuma revisão fora do escopo de arquivos afetados foi realizada. Publicação registrada separadamente em PROGRESSO.md e na entrega.

Incremento living-club-1 em17/12/2026, base db2de2c: check final205casos/204aprovados/zero falhas/1ZIP externo opcional ignorado, tipagem/build aprovados. Focados8/8 incluem prestígio/faixas/tetos/seca, estrelas/perda/mentoria, ingresso/avisos, replay completo comercial/termos congelados/tampering/v4antigo e temporada sintética6clubes/duas divisões+copa internacional antes/depois da virada. Edge desenvolvimento23/23 mais cenário novo de flags estrela1/1; integração calendário+comercial+virada5/5. Smoke HTML1/1. Bundle655,98kB/gzip197,01kB; avisos Zod não bloqueantes. UTF-8 reparado com autorização específica apenas no byte inválido inserido nesta tarefa, sem reverter conteúdo. Edge produção24/24PASS (~2,1min), após build final e sem alterações de runtime; inspeção direta sem erro de console/requisição. Revisão focada posterior encontrou cinco defeitos (gestor adicional/contratos IA, aprovação de copa, acesso sem destino, bônus pré-assinatura e ingresso extremo). Reparos com cinco regressões e replay aprovados13/13/tipagem; revisor independente confirmou os cinco reparos e regressões5/5PASS, sem finding remanescente nesses cenários. Edge pós-reparos24/24desenvolvimento e24/24produção aprovados, sem edições de runtime, em diretórios separados (~5,5/~3,3min, concorrentes com check, não benchmark isolado). Build corrigido656,98kB/gzip197,16kB aprovado. Check completo pós-reparos aprovado210casos/209PASS/zero falhas/1ZIP opcional ignorado,578,3s de testes, tipagem/build aprovados; resultados205/204 acima são intermediários. Validação encerrada sem alterações de runtime durante as baterias finais. Publicação não efetuada. Consultar PROGRESSO.md para fechamento, não extrapolar estes testes a celular físico/outros navegadores.

### 14.3 Calibração e experimento

- [docs/relatorio-calibracao-events-1.md](docs/relatorio-calibracao-events-1.md): bateria seeded de cenários do motor causal de cinco atributos, com limites e achados.
- [docs/relatorio-experimento-atributos.md](docs/relatorio-experimento-atributos.md): 200 jogos por perfil sintético (400 no total), energia/ações/qualidade e contraste técnico/pressionador de overall parecido.
- [scripts/experiment-attributes.ts](scripts/experiment-attributes.ts): reproduz fixtures/experimento sem usar saves pessoais.

Não extrapolar esses ensaios para avaliações de atletas reais ou promessa de superioridade universal de uma tática. O relatório final preserva o achado negativo de que o perfil técnico **não** teve conversão empírica maior naquela mistura; qualidade recebida e probabilidade condicional numa chance igual são perguntas distintas. Coeficientes ainda não foram validados contra dados empíricos de futebol real.

## 15. Estado atual, limites e planejamento

### 15.1 Matriz de implementação

| Sistema | Estado atual |
|---|---|
| Liga de teste/calendário/tabela | Recorte não oficial; v4 consecutivo, formatos antigos conservam temporada única |
| Elenco, autoescalação e três posturas clássicas | Implementado |
| Quatro algoritmos/versionamento compatível | Implementado; attributes-1 padrão novo, modelos antigos preservados |
| Táticas/formações/substituições/IA detalhada | Implementado, heurístico/provisório; regras/IA diferem por modelo; ux-stadium-setpieces-1 acrescenta preferências manuais de bola parada e arraste acessível como comando |
| Energia/cartões/suspensões/descanso | Calendário v4 diário e disciplina por torneio; descanso3dias/global preservado no v2/v3; sem lesão persistente |
| 18 atributos/overall/treino/evolução | Padrão das novas carreiras; antigas só ativação explícita; fórmulas provisórias |
| Campo 2D/feed/estatísticas/momentum/notas/MVP | Implementado como visualização/telemetria, não física |
| Competições | v4 ligas e copas compartilhadas, tabela/chave/pênaltis; padrão uma liga. Líderes/ficha antiga no caminho v1/v2/v3 |
| Mercado/observação/compras/caixa/folha | Ledger auditável; contratos comerciais living-club-1 e contratos de atletas market-contracts-1 validados localmente (10.7); coeficientes provisórios |
| Saves v1/v2/v3/v4 e packing causal | Implementados entre sessões; replay total v4, validação histórica v1–v3; sem autenticidade criptográfica |
| HTML autossuficiente | Implementado, somente clássico mínimo; gerado local |
| Próxima temporada/envelhecimento/base | v4 com virada explícita, aposentadoria seeded, levas/decisões e histórico compacto; regras provisórias |
| Múltiplas divisões/copas | Executáveis por dados no v4; acesso/rebaixamento na virada entre divisões compatíveis da mesma pirâmide |
| Contratos/vendas/empréstimos/mercado IA/scouting | Mercado contratual market-contracts-1 validado localmente (10.7); scouting avançado ausente; carreiras antigas preservadas |
| Moral/entrosamento/fase recente como fatores | Planejado; forma exibida não realimenta motor |
| Patrocínios/fornecedor/TV/cota/PPV/sócio/naming rights | Master/fornecedor/perfilTV/sócio implementados em living-club-1; demais espaços/PPV/naming rights ausentes |
| Reputação/estádio dinâmicos | living-club-1 com reputação0..100/torcida/diretoria; antigas ±0,01 por resultado preservadas; ux-stadium-setpieces-1 acrescenta obras com custo/prazo/tetos/replay (§10.12), sem migração dos antigos |
| Grade/técnicos/carreira profissional | manager-career-1:16presets/autoescalação ótima/IA reativa, passagens/auditoria/ultimato/desemprego/vagas; parâmetros e limites em10.8 |
| Staff e saúde persistente | staff-injuries-1: quatro cargos de clube, contratos/folha/conselhos/treino/base, lesões por RNG, sacrifício por fixture e pausa médica; calibração provisória/validação final em10.9 |
| Preparação LAN | Até4gestores no domínio e autoridade explícita; sem rede/lobby/sincronização |
| Pacotes externos | Startup dinâmico validado, namespaces/colisões/erro amigável; sem editor visual |
| Autosave/save parcial/backend/desktop empacotado | Ausente ou decisão futura, não recursos disponíveis |

### 15.2 Limites esportivos concretos

Não há impedimento, laterais/arremessos, clima/árbitro/VAR, coordenadas métricas de falta, trajetória física, disputa aérea contínua, três janelas de troca, abandono por mínimo de atletas, intervalo próprio ou prorrogação. Shootout de copa existe fora do motor de tempo normal. GK pode construir/cobrar no modelo individual, mas não é escolhido como infrator nas listas de jogadores de linha das faltas. Esses limites não invalidam o loop jogável; delimitam o que não se deve inferir dele.

Pancada causal dos modelos históricos significa evento/redução de energia; staff-injuries-1 e marcas inclusivas acrescentam lesão persistente probabilística (§10.9). Energia zero não retira automaticamente o jogador. Momentum não causa moral. Potencial não é força inicial. Reputação/capacidade não entram diretamente no chute; `sourceLevel` influenciou geração histórica da força-base, portanto não existe independência absoluta dos metadados de origem.

### 15.3 Limites técnicos e pontos de atenção conhecidos

Constatações abaixo são de leitura de código; quando não reproduzidas dinamicamente nesta tarefa, não são apresentadas como falhas confirmadas em navegador:

- Projeções e origem são leitura por convenção, não deep readonly garantido; snapshots internos não são validados como arquivos públicos.
- Fingerprint continua string JSON não canônica, não autenticação. Save v3 moderno reexecuta economia, não partida/RNG/treino/disciplina integrais. Save v4 reexecuta esses sistemas e compara estado completo; o custo cresce com dias, jogos e decisões e continua síncrono, sem Worker/checkpoints.
- Ownership histórico é replayável; vetor histórico de atributos e ações/energias completas de cada partida não são guardados.
- `topScorers` em `roundSimulator.ts` conserva `clubId` da origem após transferências; a tela de líderes faz consulta própria e mostra clube atual. Escolher a API certa para nova funcionalidade.
- Autoescalar mantém ordem-base 4-3-3 mesmo com outra formação selecionada; não é otimização posicional universal.
- UI rápida é síncrona, sem Worker; tabelas/dataset são locais em memória e sem virtualização/lazy loading por tela. O dataset saiu do bundle React; métricas do build atual constam do progresso. Desempenho em hardware fraco não foi certificado.
- Competições/Mercado ocultos continuam montados. Em ux-stadium-setpieces-1 a composição remonta consultas por identidade de carreira; ClubQuickView ignora Escape/foco quando há ancestral hidden/inert/aria-hidden. Ficha de atributos do Elenco usa disclosure com foco no summary ao recolher; não há armadilha modal.
- Estado local de consulta é reiniciado em criação/importação por identidade+seed+clube. Filtros não são persistência de carreira.
- Dashboard usa resultado detalhado real quando disponível e fallback clássico. Snapshot pós-jogo completo some ao recarregar.
- Navegadores além do Edge, celular físico e leitores de tela não constam da validação final citada; não afirmar conformidade universal.
- `README.md`, `CLAUDE.md` e docs contêm trechos históricos. Por exemplo, a antiga referência a `LEIA-ME.md` precede sua renomeação; o arquivo atual é `README.md`. Este documento não reescreve todo o histórico.

Não foi realizada auditoria exaustiva de segurança/performance, nem levantamento de todos os estados combinatórios de regras. Questões não confirmadas devem ser verificadas com teste específico antes de uma proposta virar correção. Os pontos acima delimitam funcionalidades não cobertas por este incremento; não são alegação de auditoria completa.

### 15.4 Planejamento comercial não é implementação

[docs/requisitos-discutidos.md](docs/requisitos-discutidos.md) registra: master/manga/outros espaços, fornecedor, TV/transmissão/cota coletiva/PPV, planos de sócio e naming rights, ao menos três perfis relativos ao porte atual, escolha de garantias e bônus, direitos coletivos e reputação viva. Fórmulas/coefs e sequência final seguem pendentes. Não reutilizar as fórmulas econômicas de compra como se já fossem contratos comerciais; não inventar três ofertas monetárias universais nem hierarquia por nome de clube.

## 16. Extensão segura e manutenção

Esta seção orienta onde uma mudança precisa tocar; **não autoriza implementá-la** nem exige reaproveitar código que seja inadequado. Sistemas novos dependem de aprovação/escopo/testes conforme [CLAUDE.md](CLAUDE.md).

### 16.1 Invariantes que não podem se perder

1. Domínio sem React/DOM/I/O; loader externo em src/data; UI despacha comandos com ator e exibe projeções.
2. Mesmo loop/RNG por partida para rápido e ao vivo; preservar ordem de sorteios dos modelos históricos.
3. Migrações/ativações explícitas, sem mudar modelo ao importar save antigo.
4. Separar schema de save, engineVersion, simulationModel e stateVersion.
5. Origem/histórico preservados; IDs estáveis e propriedade por rodada (v3) ou data+sequência (v4) para validar participantes antigos.
6. Rodada histórica ou batch de data v4 fecha todos os jogos uma vez; consulta/tabela parcial não grava placar definitivo.
7. Fadiga aplicada uma vez no caminho do modelo correto; não combinar helpers homônimos indevidamente.
8. Desenvolvimento usa participação real no commit e não soma bônus de temporada depois de 38 incrementos.
9. Preço/contrato histórico não muda por projeção atual; rebalanceamento econômico exige estratégia própria/versionamento.
10. Exportar o estado canônico, nunca projeção reduzida/displayDetailed ou snapshot parcial não suportado.
11. Arrays e managerStates modernos são autoridade; aliases singulares só compatibilidade. Até4gestores não equivale a rede autenticada.
12. Reproduzir ledger temporal com mesmas fórmulas e dados históricos; não validar transação usando saldo final, não cobrar duas vezes uma rodada v3 ou mês/clube v4.

### 16.2 Superfícies de mudança por tipo

| Mudança proposta | Áreas que precisam ser avaliadas juntas |
|---|---|
| Atributo novo/peso/escala | `attributes`, geração, motor individual, energia/desenvolvimento, codec, ficha, experimento e compatibilidade |
| Evento/estatística nova | `detailedTypes`, motor, ações/notas, momentum, packing/validação relacional, feed/detalhes e invariantes |
| Alteração matemática | Modelo explícito/compatibilidade, constantes, RNG, testes rápidos/live, baterias de seeds; não trocar apenas coeficiente de modelo congelado sem decisão |
| Comando ao vivo | `MatchCommand`, validação por modelo, decisões/pause no controlador, fingerprint/histórico, UI e codec de resultado |
| Formação/posição | `Position` versus aliases, slots/setores, autoLineup, GK/linha, IA/trocas, pitch e validação de lineup/save |
| Próxima temporada | Identidades de temporada/fixture, calendário, idade, disciplina, descanso/treino, ownership/contratos/economia, migração/save e fluxo UI; não basta chamar phase season |
| Contrato/comercial/folha recorrente | Estado próprio e ledger temporal, termos assinados, idempotência de pagamentos, projeções/forecast separados de caixa e validação por replay |
| Copas/múltiplas competições por clube | `calendar`, `competitions`, `dates`, disciplina por competição, economia mensal, codec4 e UI de chave; preservar contratos disjuntos v3 |
| Save parcial/autosave | Contrato público novo, validação do snapshot/RNG/comandos, transação de rodada/recovery, retomada UI e limites; não exportar objeto interno sem especificação |
| Otimização/Worker | Preservar transições/determinismo, serialização, fronteiras de comandos/pausa, atomicidade e testes de equivalência |

### 16.3 Roteiro de verificação para futuras tarefas

- Ler instruções/progresso/este documento e conferir Git antes de alterar.
- Determinar explicitamente modelo e formato afetados; registrar decisão relevante em documento específico/escopo.
- Inspecionar função produtora, consumidores, codec e testes do campo; não estender só a interface TypeScript.
- Manter testes históricos e acrescentar regressões da nova regra/fluxo; usar seeds pareadas para efeitos causais.
- Para UI previewável, executar o fluxo real e conferir conteúdo/erros/interações/responsividade pertinente, não apenas build.
- Registrar o que foi realmente executado versus lido/histórico; não declarar ZIP opcional exercitado se foi ignorado.
- Atualizar este arquivo na mesma tarefa quando comportamento, relações, limites ou contratos mudarem; atualizar `PROGRESSO.md` com validação e situação de publicação.
- Revisar diff e caminhos; não incluir dados locais/saves/credenciais/artefatos gerados. Não executar referências legadas nem fazer merge em main sem autorização.

## 17. Índice de referências

### 17.1 Primeiras leituras por pergunta

| Pergunta | Ponto de partida |
|---|---|
| Como começa e avança uma carreira? | `calendar.createCalendarCareer`/`advanceDay`/`startCalendarMatchday`/`commitCalendarMatchday`; v3 `roundSimulator.createModernCareer`/`startRound`/`commitRound`; `useCareerController.reducer`; `game.createCareer`/`advanceRound` no clássico |
| Qual algoritmo está em uso? | `DetailedCareer.simulationModel`, `matchEngine.startDetailedMatch`/`stepMinute`; fallback de `startRound` |
| Como muda chance de gol? | `game.advanceMatchMinute` (clássico), `legacyMatchEngine.stepMinute`, `matchEngine.stepMinute`, `attributeMatchEngine.shotConversionProbability` |
| Onde estão pesos/táticas? | `attributes.POSITION_WEIGHTS`; `matchBalance`; `tactics.tacticalModifiers` |
| Quem ganha assistência/nota? | Passe criador/goal nos motores; `ratings.ratePlayer`; validação `detailedSave.validateResult` |
| Quando descansa/evolui? | `calendar.advanceDay`/`commitCalendarMatchday`; v2/v3 `roundSimulator.commitRound`/`prepareNextRound`; `development.developPlayer`; controlador `completed` |
| Quem é dono de um jogador? | `management.currentClubs`/replay de `transfers`, não `origin` isolada |
| Por que preço não segue overall mostrado? | `management.baseClubs`/`financialCareer`/`marketPlayers` versus projeção de atributos |
| O que pode ser salvo? | `save` → `classicSave`/`detailedSave`/`calendarSave`; controlador `save`/`load` |
| Por que rodada continua em outra aba? | Sessão/timer no hook, composição/mounting em `App` |
| Como acrescentar um recurso sem inventar o passado? | Contratos/migrações/validação por fixture + seção de invariantes e docs do incremento |

### 17.2 Documentação específica

- [README.md](README.md): acesso, preparação e limites gerais, incluindo seções históricas.
- [PROGRESSO.md](PROGRESSO.md): execução/testes/publicação por marco, com resultados antigos preservados.
- [docs/dados-locais.md](docs/dados-locais.md) e [docs/fonte-de-dados.md](docs/fonte-de-dados.md): provisionamento/licença/formato externo.
- [docs/mvp-local.md](docs/mvp-local.md) e [docs/motor-por-minuto.md](docs/motor-por-minuto.md): clássico e extração compatível.
- [docs/motor-detalhado.md](docs/motor-detalhado.md), [docs/motor-eventos-setores.md](docs/motor-eventos-setores.md), [docs/atributos-energia-evolucao.md](docs/atributos-energia-evolucao.md): contratos dos incrementos esportivos.
- [docs/interface-detalhada.md](docs/interface-detalhada.md), [docs/central-rodada-ao-vivo.md](docs/central-rodada-ao-vivo.md), [docs/frontend-retro90s.md](docs/frontend-retro90s.md): fluxo e UI por etapa.
- [docs/calendario-competicoes.md](docs/calendario-competicoes.md): datas, competição genérica, disciplina, folha mensal e replay v4.
- [docs/gestao-competicoes-mercado.md](docs/gestao-competicoes-mercado.md): economia/compra/consultas.
- [docs/escopo.md](docs/escopo.md), [docs/requisitos-discutidos.md](docs/requisitos-discutidos.md): direção e requisitos, não inventário de funções prontas.
- [docs/avaliacao-legado.md](docs/avaliacao-legado.md): avaliação estática das referências; não um módulo executável desta aplicação.
- [docs/colaboracao-github.md](docs/colaboracao-github.md), [docs/segundo-computador.md](docs/segundo-computador.md): colaboração/preparação.

### 17.3 Regra de interpretação final

Para outra IA: antes de afirmar que um recurso existe, localizar contrato **e caminho de execução**. Antes de alterar uma regra, localizar os consumidores e o codec. Antes de dizer que foi validado, distinguir teste lido, execução atual e registro histórico. Quando o código e a intenção futura divergirem, descrever os dois separadamente, sem completar a implementação na imaginação.
