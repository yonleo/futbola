# Inventário do pedido de frontend retrô

## Criados (19)

### Layout (5)
- `src/components/layout/TopBar.tsx`
- `src/components/layout/NavBar.tsx`
- `src/components/layout/StatusStrip.tsx`
- `src/components/layout/RetroPanel.tsx`
- `src/components/layout/RetroTable.tsx`

### Componentes compartilhados (2)
- `src/components/ClubName.tsx`
- `src/components/MatchDetails.tsx`

### Telas (6)
- `src/screens/ClubPickerScreen.tsx`
- `src/screens/DashboardScreen.tsx`
- `src/screens/SquadTacticsScreen.tsx`
- `src/screens/LiveRoundScreen.tsx`
- `src/screens/CompetitionsScreen.tsx`
- `src/screens/MarketScreen.tsx`

### Controle, domínio, estilos, testes e documentação (6)
- `src/hooks/useCareerController.ts`
- `src/domain/round.ts`
- `src/styles/retro90s.css`
- `tests/round.test.ts`
- `tests/browser/retro.spec.ts`
- `docs/frontend-retro90s.md`

Este inventário é um arquivo adicional criado: `docs/arquivos-frontend-retro90s.md` (20 arquivos criados ao incluí-lo).

## Arquivos existentes alterados (8)
- `src/App.tsx`: substituição do monólito pela composição de telas/layout/controller.
- `src/style.css`: import único do design system retrô.
- `tests/browser/mvp.spec.ts`: seleção das novas abas mantendo as verificações originais.
- `CLAUDE.md`: direção visual, arquitetura e limites atuais.
- `LEIA-ME.md`: como acessar a UI principal, alternativa e limites.
- `docs/escopo.md`: decisão do frontend retrô e papel do standalone.
- `docs/mvp-local.md`: resultado deste marco e compatibilidade.
- `docs/motor-por-minuto.md`: vínculo com a integração ao vivo posterior.

## Artefatos regenerados
- `Jogar-Brasfoot.html`: regenerado pelo teste standalone; a fonte e o CSS alternativos não foram alterados, pois o domínio já utilizado por ele não mudou.
- `dist/`: build Vite gerado (HTML e bundles com hash, não fonte).
- `test-results/`: capturas e resultados Playwright substituídos pelas execuções atuais (não fonte).

## Não alterados

`package.json`, `package-lock.json`, `src/main.tsx`, `src/domain/types.ts`, `src/domain/game.ts`, `src/domain/random.ts`, `src/domain/save.ts`, `src/standalone.ts`, `src/standalone.css`, configurações Vite/Playwright e scripts de build/importação. Nenhuma dependência foi adicionada. Banco, ZIP e referências do legado foram preservados; nenhum código/CSS do legado foi copiado/importado/executado.

Esta pasta não tem repositório Git. O inventário descreve as edições realizadas neste pedido e os artefatos regenerados, não um diff de commit.
