# Motor detalhado na interface React

## Entrada e compatibilidade

A autorização de 15/12/2026 conecta a API detailed-1 à interface principal. Uma carreira nova começa clássica para manter compatibilidade: use **Ativar motor detalhado**, com confirmação explícita, para migrar. Exporte um backup v1 antes se quiser guardá-lo. A origem v1 e o histórico permanecem preservados; não há conversão reversa nem criação de estatísticas antigas inexistentes. Importar v1 não migra automaticamente; importar v2 retoma como detalhado.

O controlador guarda a carreira real e a sessão fora das telas. `careerView.ts` cria uma projeção de leitura para consultas comuns, nunca usada como save v1 da carreira detalhada. Exportação usa exclusivamente o codec da versão real. A escalação nova fica em `DetailedCareer.lineup`, sem alterar `origin`; campos opcionais mantêm saves v2 anteriores legíveis. v1 mantém limite de 8 MB, v2 de 32 MB. Comandos táticos entre ticks não têm limite artificial de eventos por minuto/partida no codec; a consistência dos vínculos e o limite global de tamanho continuam validados. Sem auto-save ou importação de partida parcial.

## Modelo causal events-1 — 16/12/2026

Novas ativações explícitas usam o motor por eventos/setores; saves detalhados antigos sem marca mantêm o perfil anterior. A faixa de informação identifica o modelo. A UI apresenta finalizações bloqueadas separadas de fora, recuperações ofensivas e pancadas leves reais; narrar não consome RNG. O save pode transportar circulação em `packedEvents`, reconstruída pelo codec sem perda. Consulte `docs/motor-eventos-setores.md` para regras e compatibilidade. Gestão v3 já permite compras/observação conforme `docs/gestao-competicoes-mercado.md`; referências a Mercado apenas consulta neste documento são históricas.

## Antes e durante a rodada

- Elenco & Tática oferece cinco mentalidades, sete estilos e cinco formações no detalhado; mostra energia e jogos de suspensão reais. Suspensos não podem ser selecionados. Autoescalar exclui suspensos; a regra automática mantém a ordem-base 4-3-3, portanto revise a adequação às funções ao escolher outra formação.
- Jogar rodada e Acompanhar ao vivo compartilham seed e transições. Sem decisões diferentes, geram o mesmo save. Rodada simultânea encerra apenas após todas as partidas, com acréscimos finais de 3..7 minutos.
- Pausar, continuar e avançar um minuto não reiniciam partidas ao navegar entre abas. Arquivos e escalação pré-jogo ficam bloqueados durante a sessão. Decisões ao vivo atuam apenas no clube gerenciado, inclusive durante pausa.
- Mentalidade/estilo/formação são comandos imediatos. Substituição permite dois cliques nas listas (titular e reserva) ou o formulário Sai/Entra/Confirmar: até cinco, sem reentrada de removidos/expulsos, respeitando a função de goleiro. Decisões aceitas pausam atomicamente a rodada para revisão. Reservas entram com 100 de energia, conforme o requisito do motor.
- Cada placar da rodada é selecionável. O campo 2D único exibe as duas formações espelhadas, jogadores ativos, energia, nota e marcas reais. Cada jogador abre um cartão de ações; há lista textual alternativa. É posição fixa por formação, não animação física. A central completa (velocidades, tabela projetada, narração e pós-jogo) está documentada em `docs/central-rodada-ao-vivo.md`.

## Estatísticas e resultados

Detalhes mostram posse, finalizações no alvo/fora, grandes chances, xG, escanteios, faltas, cartões, defesas, passes tentados/completos/precisão, eventos, notas e melhor da partida. Ações individuais completas são consultáveis enquanto o snapshot está ativo; o save concluído mantém notas/MVP/eventos/estatísticas, não o snapshot completo. Competições → Jogos permite rever os resultados detalhados. Artilharia reúne gols e assistências disponíveis; históricos v1 não tinham assistências.

Fluxo de jogo usa exclusivamente `momentumByMinute` real da simulação: barras de −100 a +100, mandante positivo e visitante negativo. Não representa probabilidade de gol. Eventos-chave têm marcações, detalhes por hover/seletor acessível por teclado, textura opcional e tabela alternativa. Paleta azul/laranja validada contra superfície clara; aviso de contraste do laranja é atendido com rótulos e tabela. Sem cores aleatórias, amostras inventadas ou RNG na apresentação.

## Descanso provisório

A UI agenda três dias de descanso (24 pontos, teto 100) uma vez entre rodadas, inclusive folgas, via `prepareNextRound`. `restedRound` persiste no save para impedir recuperar novamente por recarga/clique. O fechamento do domínio isoladamente continua preservando cansaço real; a preparação é uma política explícita da interface. É provisória, não calendário oficial nem tela de treino. Suspensões exigem trocar titulares/Autoescalar antes de jogar novamente.

## Limites

Mantidos: temporada única, mercado só consulta, sem lesões/moral/entrosamento novos, sem contratos comerciais nem persistência automática. Fórmulas, disciplina e descanso ainda precisam de calibração. HTML mínimo continua somente mvp-1/save v1. Nenhum código do legado foi copiado. Celular físico, outros navegadores e leitores de tela não são cobertos pela validação Edge automatizada.

## Verificações

`tests/detailedIntegration.test.ts`: compatibilidade de save v2 antigo, lineup, descanso idempotente/persistido, origem imutável, projeção, rápida versus passos e temporada completa de 38 rodadas com round-trip em todas as rodadas. `tests/browser/detailed.spec.ts`: confirmação/cancelamento da migração, táticas/formação, cinco trocas, bloqueios, pausa entre abas, passo, 375 px/teclado, estatísticas/fluxo/notas/artilharia, download/upload e rejeição de v2 inválido preservando carreira. Resultados efetivamente executados registrados em `PROGRESSO.md`.
