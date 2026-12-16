# Frontend retrô original — 15/12/2026

## Auditoria e direção

O App original concentrava telas, formulários, navegação e arquivos; o CSS misturava tokens/layout/telas, sem ordenação ou cabeçalho fixo. A interface alternativa duplicava renderização. O domínio já oferecia passos por minuto, mas a carreira só persistia resultados concluídos.

A direção aprovada neste pedido é uma interface original de software esportivo dos anos 90: gabinete prata (#c8cdd0), painéis claros (#edf0ed), texto grafite (#263238), verde (#204d3b), barras marinho (#203d58), placar âmbar (#ffd16a). Tahoma/sans local para nomes; Consolas/monospace local para números. Bevel por cores das bordas, sem sombras, fontes externas, animações decorativas ou cópia de aparência específica de jogo existente. Nenhum código/CSS do legado foi lido, importado ou transportado neste incremento.

## Arquitetura

- `App.tsx`: composição e seleção de telas, barra da carreira e navegação.
- `hooks/useCareerController.ts`: ciclo de carreira, reducer, sessão ao vivo, save manual, confirmação, erro e aviso de saída. A sessão e seu temporizador não pertencem às telas.
- `components/layout`: TopBar (ações/mini-placar), NavBar, StatusStrip, RetroPanel e RetroTable genérica com ordenação acessível (`aria-sort`), valores numéricos e cabeçalho fixo.
- `components/ClubName.tsx`: identidade/escudo estritamente PNG base64, sem URLs externas provenientes do save.
- `components/MatchDetails.tsx`: placar, estatísticas e eventos compartilhados entre telas.
- `screens`: Clube, Elenco & Tática, Rodada, Campeonatos & Ligas, Mercado e escolha inicial de clube.
- `styles/retro90s.css`: tokens, controles, layout e responsividade. `style.css` vira entrada única por import.
- `domain/round.ts`: coordenação da rodada por minuto, sem dependência da interface.

React é a UI principal. `standalone.ts` e seu CSS/HTML continuam como alternativa mínima compatível com saves de rodadas concluídas e com o smoke existente. Não recebem novas telas nem acompanhamento ao vivo. O HTML independente não é a demonstração do redesign: use React/Vite para a interface retrô.

## Navegação e dados reais

Cabeçalho/abas ficam sticky em um único bloco; o mini-placar existe apenas durante sessão ativa e permite voltar à rodada. Ao mudar de aba, relógio e RNG continuam; a pausa continua pausada. Competições e Mercado conservam estado de consulta entre abas, sem desabilitar sua consulta durante o jogo. Escalação pré-jogo fica bloqueada enquanto a rodada está ativa. Após ativação explícita de detailed-1, há comandos táticos e substituições durante a partida; consulte `docs/interface-detalhada.md`.

Tabela de classificação preserva ranking esportivo ao ordenar uma coluna. Mercado é consulta real dos atletas da carreira com filtros por nome/posição/clube e ordenação: não há comprar/vender, preço, orçamento ou negociação fictícios. No marco clássico não existiam lesão, cartões ou cansaço; não foram inventados badges. A integração detailed-1 posterior exibe energia e suspensão reais, mas não lesões; o badge T informa titular de verdade.

## Rodada ao vivo e compatibilidade

`startRoundSession` inicia as partidas da rodada com as mesmas escalações/táticas/seeds do avanço rápido. `advanceRoundMinute` avança os jogos pelo núcleo existente. `commitRoundSession` aceita apenas rodada completa correspondente à carreira, sem resultados já registrados. O reducer registra o fechamento e remove a sessão na mesma transição, impedindo duplo fechamento por timer/clique. `Finalizar rodada` usa as mesmas transições até 90, sem consumir sorteios por apresentação.

O temporizador usa 650 ms na velocidade 1x; a central detalhada também oferece 2x/4x/Turbo, conforme `docs/central-rodada-ao-vivo.md`. O intervalo é apresentação e não um relógio esportivo real. Não há catch-up por tempo de parede: aba/janela em segundo plano pode sofrer throttling sem alterar sequência de eventos. Pausar/continuar e passo manual preservam a seed. O teste de domínio compara a rodada inteira acompanhada e rápida.

Carreiras clássicas mantêm `schemaVersion: 1`, `engineVersion: mvp-1`; carreiras explicitamente migradas usam save v2/detailed-1, com codec próprio. Durante sessão, Salvar/Carregar/Nova carreira são bloqueados, há aviso nativo de saída e a exportação deve aguardar conclusão. Não se exporta um save parcial enganoso. Recarregar/fechar e aceitar sair descarta o progresso não exportado, inclusive sessão; não foi introduzido armazenamento automático. Importar snapshot de partida permanece fora do contrato público.

## Validação

Validação concluída: 20 testes de domínio/importação, tipagem/build, 1 smoke HTML e 6 testes reais Edge em desenvolvimento e produção passaram. Após ajustar as abas mobile para duas linhas, build e os 6 testes de produção passaram novamente. Capturas desktop/mobile e rodada pausada foram inspecionadas; cabeçalho sticky sem sombras confirmado por estilo computado, console sem erros. Avisos não bloqueantes: comentários do Zod e bundle principal de cerca de 705 kB. Outros navegadores, celular físico e leitores de tela não foram validados. Resultados e limitações também registrados em `docs/mvp-local.md`. Além dos testes anteriores, `tests/round.test.ts` verifica igualdade rápida/acompanhada, imutabilidade, fechamento único, folga e save válido. `tests/browser/retro.spec.ts` cobre pausa, troca de abas, relógio persistente, mini-placar, bloqueios, igualdade de saves, filtros, ordenação, sticky e largura 375 px. Os testes antigos foram adaptados somente aos nomes/agrupamento novos das abas, mantendo suas verificações de temporada e arquivos.
