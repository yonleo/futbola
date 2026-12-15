# Marco local 0.1 — situação e continuidade

## Decisões aprovadas

O responsável aprovou iniciar o projeto com TypeScript e React, execução local no navegador e interface simples, sem sombreamentos ou textos desnecessários. O marco é a temporada mínima descrita na conversa, não todos os sistemas do planejamento. Desktop/Electron não foi aprovado como obrigação. Save inicial é exportação/importação JSON; armazenamento definitivo continua aberto.

## Arquitetura criada

`src/domain/types.ts` define entidades e contratos. `random.ts` implementa hash e RNG por partida. `game.ts` contém escalação, calendário genérico ida/volta, simulação e classificação sem DOM. `save.ts` aplica schema e invariantes relacionais com Zod. `src/App.tsx` apresenta React; `src/standalone.ts` é uma interface alternativa para entrega sem instalar dependências, usando as mesmas regras. `scripts/import-data.cjs` lê TOML e CSV no ZIP sem executar conteúdo da fonte. `scripts/build-standalone.cjs` empacota o HTML com esbuild.

Nenhum código legado foi incorporado ao núcleo. Referências antigas continuam preservadas, sem execução. O projeto não usa localStorage, sessionStorage ou IndexedDB. A aplicação web não é um artefato conectado nem servidor externo. O estado fica na memória da página e arquivos JSON são baixados explicitamente.

## Importação verificada

O manifest do banco informa formato 1, nome Brasfoot Next 2027, versão 2027.15. `leagues/bra.toml` define competição, mas não lista os IDs participantes. Por isso, não foi inferida uma composição oficial da Série A. O MVP seleciona os 20 clubes brasileiros de maior `level` e desempata por ID; nomes apresentados como Liga de teste.

Foram lidos 64 clubes brasileiros, com 149 avisos registrados em `importacao-mvp.json`. A fonte contém nomes ausentes; nessas linhas aplica identificação provisória com aviso, preservando o ZIP original. O recorte final tem 648 atletas. Não existe mapeamento automático de potencial para overall: overall de teste usa nível do clube, flags de titular/estrela e variação determinística por identidade. Atributos usam função/posição e características para pequenas diferenças. A fórmula é heurística provisória, não reprodução do motor original nem avaliação factual dos atletas. Estado serializado guarda os valores gerados; reimportação não altera carreira já exportada.

IDs de atleta usam clube de origem, hash de nome/posição/país e ocorrência para duplicados; continuam iguais dentro da carreira, mas não garantem reconciliação entre mudanças de nome/transferências em versões externas da base. Atualizar banco não modifica saves já criados; futura reconciliação externa é tarefa separada.

## Motor MVP

Executa 90 passos discretos com criação de chances por setor, qualidade da oportunidade e conversão. Mando influencia criação uma vez; postura ofensiva também abre espaço para o adversário. Jogadores fora de função recebem fator explícito. Não há resultados predeterminados nem bônus por nome/reputação do clube. Cada confronto deriva seed da seed da carreira e do ID da partida, independente da ordem das outras partidas.

Fatores aprovados para o motor final que ainda não existem neste marco: fase, entrosamento, moral, fadiga persistente, lesão, disciplina, substituições e decisões ao vivo. Não exibir controles falsos para esses sistemas. A apresentação atual é instantânea e não há modo ao vivo na interface. Desde o incremento de 15/12/2026, o núcleo oferece transições minuto a minuto com snapshot/RNG serializável e equivalência testada com o modo rápido. Isso não significa save público de partida em andamento nem comandos ao vivo já implementados; ver `motor-por-minuto.md`.

Desempate MVP: pontos, vitórias, saldo, gols pró e ID estável. Não é declaração do regulamento oficial brasileiro. Não há virada de temporada; o encerramento mostra campeão e permite exportar.

## Resultado das verificações — 14/12/2026

O impedimento anterior de instalação foi resolvido neste computador. Node/npm não estavam instalados; com autorização do responsável foi instalado Node.js LTS 26.15.0 via pacote oficial, com npm 11.21.3. `npm install` concluiu sem 403 e gerou `package-lock.json`. Versões efetivas principais: React/React DOM 19.3.1, TypeScript 5.9.3, Vite 6.4.6 e Playwright 1.66.0. O terminal já aberto antes da instalação pode precisar ser reaberto para atualizar seu PATH.

A auditoria inicial encontrou vulnerabilidades altas em TOML 3 e Zod 3. Foram atualizados especificamente para TOML 5.0.1 e Zod 4.6.7, sem `audit fix --force`. A API utilizada permaneceu compatível; um teste novo abre o ZIP somente para leitura e valida manifest, liga e metadados dos 20 clubes com o parser atualizado. Banco, relatório de importação e ZIP não foram regenerados nem alterados. `npm audit` passou com zero vulnerabilidades conhecidas.

### Verificações executadas

- `npm run check`: 12 testes de domínio/importação passaram, incluindo calendário, elencos, determinismo, temporada, save/load, seed histórica, parser TOML real e propriedades agregadas sintéticas. Tipagem de toda a aplicação e build React/Vite passaram.
- `npm run test:standalone`: regenerou `Jogar-Brasfoot.html` e passou 1 smoke test de temporada em DOM simulado. Esse teste continua sendo identificado como simulado.
- `npm run test:browser`: 4 testes Playwright passaram em Edge 159.0.4402.55 real/headless contra o servidor de desenvolvimento (5173) e novamente contra o build de produção servido via Vite preview (4173).
- No navegador: pesquisa sem acentos e sem resultados, escolha de clube, onze titulares únicos, goleiro exclusivo no gol, bloqueio de duplicados, troca de atleta, autoescalação, tática, resultados, detalhes e consulta de rodadas futuras, classificação com 20 clubes/38 jogos cada e encerramento de 380 partidas.
- Download JSON pelo navegador e upload por seletor de arquivo, recarga após exportação e retomada. A próxima rodada após importar produziu objeto completo idêntico ao da continuação sem recarregar (mesmas entradas, seed, resultados e eventos).
- Arquivo de formato inválido foi rejeitado preservando a carreira. Confirmações de importação/nova carreira foram aceitas e recusadas em teste. Com progresso não exportado, uma navegação para outra página gerou `beforeunload` e foi cancelada, preservando a carreira; sem progresso pendente, recarga retornou à escolha de clube.
- Compatibilidade React → HTML local `file://` → React: o save foi carregado, avançado, exportado e comparado. O HTML rejeitou arquivo inválido sem perder estado.
- Teclado: skip link, pesquisa, seleção, início, foco do título e tática. Largura 375 px: Elenco, Tabela e Jogos sem overflow horizontal da página (tabelas mantêm rolagem própria).
- Capturas desktop/mobile foram abertas e inspecionadas; telas e escudos renderizaram. O fluxo completo passou sem erros de console; o painel de produção também foi inspecionado e usado para avançar rodadas. Não houve sombras no painel inspecionado.

### Correções deste incremento

A revisão encontrou um save válido com três clubes em que o clube gerenciado folga. O React ocultava o único botão para avançar e o HTML acessava confronto inexistente após importar. Ambas as interfaces agora apresentam folga e permitem avançar a rodada da liga. O teste real cobre a importação, avanço e equivalência de save nesse caso. O motor, schemaVersion e engineVersion não mudaram.

Foi declarada uma favicon vazia em `index.html` para evitar requisição automática inexistente e erro 404 no console. Adicionados `playwright.config.ts`, `tests/browser/mvp.spec.ts`, comando `test:browser` e configurações de prévia local em `.claude/launch.json`. Referências e scripts/testes do legado permaneceram intocados e não foram executados; não foram usados saves pessoais.

### Reprodução e limites

Inicie `npm run dev`, depois execute `npm run test:browser` em outro terminal. Para produção, gere `npm run build`, inicie `npm run preview` e rode a suíte com a variável de ambiente `BRASFOOT_TEST_URL` definida como `http://127.0.0.1:4173`. O Playwright usa `channel: 'msedge'`; requer Edge instalado ou ajuste explícito do canal. Não inicia nem encerra servidores sozinho. Capturas de teste ficam em `test-results/` e são substituídas na próxima execução.

Os avisos de `NO_COLOR/FORCE_COLOR` nos testes e de duas anotações em comentários internos do Zod removidas pelo Rollup são não bloqueantes. A primeira execução identificou favicon ausente; foi corrigida. O ensaio inicial com `page.reload()` não preservou o documento como esperado; o teste de aviso foi refeito usando navegação real da página e cancelamento do diálogo. Não afirmar validação de cancelamento de recarga por atalho nativo.

O marco de uma temporada com save manual está validado nesse ambiente. Outros navegadores, celular físico, leitores de tela, calibração final do motor, execução headful fora do painel e todos os aspectos de acessibilidade não foram validados. O aviso nativo continua dependente da política do navegador e de interação prévia. Gerar um download não garante que a pessoa guardou o arquivo. Não há armazenamento automático.

## Incremento 1 — motor por minuto (15/12/2026)

O responsável aprovou a extração do motor. Implementados `startMatch` e `advanceMatchMinute`, com snapshot interno serializável, estado explícito do RNG e perfis independentes dos clubes de origem. O modo rápido reutiliza os mesmos passos. Fórmulas, sequência de sorteios, arredondamento final, formato de carreira e versões do motor/save foram preservados. A interface continua instantânea e não há importação pública de partida em andamento.

`npm run check` passou com 18 testes (12 existentes + 6 novos), tipagem e build. Referências SHA-256 de 90 confrontos e saves de duas rodadas, capturadas antes da extração, permaneceram idênticas. JSON/retomada nos minutos 0, 1, 44, 45, 89 e 90, isolamento e imutabilidade passaram. `npm run test:standalone` regenerou o HTML e passou o smoke simulado. Ver contrato e limites em [motor-por-minuto.md](motor-por-minuto.md).

Os quatro testes Playwright foram repetidos no Edge real em desenvolvimento e novamente em produção, todos aprovados (4 + 4). Incluem 38 rodadas, saves/download/upload, confirmações, teclado, largura estreita e compatibilidade React/HTML. A prévia de produção também foi usada para iniciar carreira e avançar rodada; captura inspecionada e console sem erros. Os avisos não bloqueantes de comentários do Zod no build continuam. Nenhum novo navegador, celular físico ou leitor de tela foi validado.

## Frontend retrô modular e rodada acompanhada — 15/12/2026

Pedido posterior autorizou frontend retrô original e modular em React. `App` virou composição; telas, layout, identidade/detalhes e controle da carreira foram separados. CSS próprio em `src/styles/retro90s.css` com tokens prata/verde/marinho/âmbar, bordas bevel discretas, tabelas ordenáveis e cabeçalho sticky. Navegação e mini-placar persistem durante a rodada. Mercado é consulta real por nome/posição/clube, sem negociação, preço ou status médicos inventados. React é a única UI principal; standalone mantém compatibilidade mínima, sem copiar novas telas. Nenhum código ou CSS do legado foi utilizado.

A rodada ao vivo usa sessão interna no domínio e reducer central: pausar, continuar, avançar minuto e finalizar rapidamente; a apresentação não consome RNG. Ao trocar de aba, a sessão não é recriada. Escalação e operações de arquivo ficam bloqueadas enquanto ativa. O fechamento completo atualiza a carreira de uma vez e remove a sessão; saves seguem somente entre rodadas, no formato existente. Não há salvamento automático nem importação pública de partida em andamento.

`npm run check` passou com 20 testes de domínio/importação (incluindo igualdade rodada rápida/acompanhada e fechamento único), tipagem e build. `npm run test:standalone` regenerou o HTML mínimo e passou seu smoke. Os 6 testes reais de navegador passaram em desenvolvimento, incluindo os 4 anteriores adaptados às abas novas e 2 novos de rodada persistente, pausa, igualdade de saves, ordenação, filtros, sticky e 375 px. Os 6 testes também passaram no build de produção (6 + 6 em dev/produção). Capturas desktop/mobile foram abertas e inspecionadas e o console do painel de produção não apresentou erros.

Avisos não bloqueantes: comentários do Zod removidos pelo Rollup e bundle React de aproximadamente 705 kB acima do limiar de 700 kB; não se elevou o limite nem se ocultaram avisos. Outros navegadores, celular físico e leitores de tela continuam não validados. O temporizador do navegador pode sofrer throttling em janela oculta, sem mudar os resultados determinísticos.

Contrato e inventário da arquitetura em [frontend-retro90s.md](frontend-retro90s.md). Esta reorganização não aprova finanças, lesões, negociação ou outros módulos futuros.

## Domínio detailed-1 — 15/12/2026

Implementados os módulos táticos, motor detalhado, notas e simulador de rodada, com contratos e codec de save v2 próprios. Migração explícita preserva `origin` mvp-1; novas partidas não reescrevem resultados antigos. Inclui cinco mentalidades, sete estilos, cinco formações, decisões sem consumo de RNG, cinco substituições, IA, fadiga/energia, cartões/suspensão provisória, acréscimos finais 3..7, estatísticas, momentum e notas/MVP originais. A interface e HTML continuam mvp-1; gráfico e controles novos não foram integrados à UI neste pedido de domínio.

Demonstração pública `node --import tsx scripts/demo-detailed.ts` executada: dez jogos, alteração tática aos 30′, substituição aos 60′, fechamento no relógio 97′ e round-trip de save detailed-1 concluídos. Os seis testes reais da UI existente passaram; smoke do HTML e build passaram, com os mesmos avisos não bloqueantes de Zod/bundle. O teste detectou -0 em momentum na retomada JSON; corrigido por normalização explícita. O codec recebeu schema específico de táticas para manter a tipagem estrita.

Execução final: `npm run check` passou com 44 testes unitários, tipagem e build. A suíte ampliada inclui efeitos imediatos de substituição/tática, suspensão e descanso. `npm run test:standalone` passou e os seis testes de navegador da interface mvp-1 também passaram neste ambiente. Contratos, fórmulas provisórias, API, limites e migração estão em [motor-detalhado.md](motor-detalhado.md). Não se afirmou calibração de longo prazo nem equivalência com notas oficiais de terceiros.
