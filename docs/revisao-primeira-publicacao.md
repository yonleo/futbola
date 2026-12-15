# Revisão da primeira publicação

Destino confirmado: https://github.com/yonleo/futbola (público).
Branch: setup/importacao-projeto. README.md remoto preservado sem mudanças.

66 novos arquivos candidatos (esta lista não inclui o próprio relatório):

- `.gitignore`
- `CLAUDE.md`
- `LEIA-ME.md`
- `PROGRESSO.md`
- `docs/arquivos-frontend-retro90s.md`
- `docs/avaliacao-legado.md`
- `docs/colaboracao-github.md`
- `docs/dados-locais.md`
- `docs/escopo.md`
- `docs/fonte-de-dados.md`
- `docs/frontend-retro90s.md`
- `docs/motor-detalhado.md`
- `docs/motor-por-minuto.md`
- `docs/mvp-local.md`
- `docs/requisitos-discutidos.md`
- `index.html`
- `package-lock.json`
- `package.json`
- `playwright.config.ts`
- `public/dados/LICENSE.txt`
- `scripts/build-standalone.cjs`
- `scripts/demo-detailed.ts`
- `scripts/import-data.cjs`
- `src/App.tsx`
- `src/components/ClubName.tsx`
- `src/components/MatchDetails.tsx`
- `src/components/layout/NavBar.tsx`
- `src/components/layout/RetroPanel.tsx`
- `src/components/layout/RetroTable.tsx`
- `src/components/layout/StatusStrip.tsx`
- `src/components/layout/TopBar.tsx`
- `src/domain/detailedSave.ts`
- `src/domain/detailedTypes.ts`
- `src/domain/game.ts`
- `src/domain/matchEngine.ts`
- `src/domain/random.ts`
- `src/domain/ratings.ts`
- `src/domain/round.ts`
- `src/domain/roundSimulator.ts`
- `src/domain/save.ts`
- `src/domain/tactics.ts`
- `src/domain/types.ts`
- `src/hooks/useCareerController.ts`
- `src/main.tsx`
- `src/screens/ClubPickerScreen.tsx`
- `src/screens/CompetitionsScreen.tsx`
- `src/screens/DashboardScreen.tsx`
- `src/screens/LiveRoundScreen.tsx`
- `src/screens/MarketScreen.tsx`
- `src/screens/SquadTacticsScreen.tsx`
- `src/standalone.css`
- `src/standalone.ts`
- `src/style.css`
- `src/styles/retro90s.css`
- `tests/browser/mvp.spec.ts`
- `tests/browser/retro.spec.ts`
- `tests/detailed-engine.test.ts`
- `tests/game.test.ts`
- `tests/helpers/engine-baseline.ts`
- `tests/importer.test.ts`
- `tests/match.test.ts`
- `tests/round.test.ts`
- `tests/tactics-ratings.test.ts`
- `tests/ui-smoke.test.cjs`
- `tsconfig.json`
- `vite.config.ts`

Este relatório acrescenta mais um arquivo documental, totalizando 67. Após aprovação explícita do responsável, a importação foi publicada no commit 9da377d na branch setup/importacao-projeto, com hash remoto conferido. Main e README preservados.

Excluídos: referencias/ (ZIP/legado), dataset gerado com escudos, relatório de importação, dependências, dist, HTML gerado, resultados de teste, configuração pessoal, credenciais e saves. Dados necessários ao jogo são provisionados localmente conforme docs/dados-locais.md.

Validação no clone: npm ci, 44 testes unitários sem skips, tipagem/build e 1 smoke HTML passaram. Navegador não reexecutado nesta configuração.
