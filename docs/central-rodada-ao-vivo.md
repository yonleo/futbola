# Central da Rodada ao Vivo — interface retrô

## Atualização do fluxo — 16/12/2026

Novas carreiras React já começam em attributes-1/gestão v3 e Jogar rodada inicia esta central. O timer agora usa 1x=1000 ms, 2x=500 ms, 4x=250 ms e 8x=125 ms por minuto. Turbo foi substituído por 8x; Simular Restante permanece secundário e com confirmação. Saves antigos conservam seu modelo; a migração manual citada no registro histórico abaixo aplica-se apenas a eles. Contratos e fluxo atual em ../GAME_ARCHITECTURE.md.

## Escopo

Incremento solicitado em 15/12/2026, sobre o motor detailed-1 existente. A central completa aparece em carreiras explicitamente migradas por **Ativar motor detalhado**; carreiras clássicas e HTML mínimo preservam a experiência compatível anterior. Não há migração silenciosa nem cópia de aparência/código de jogo ou serviço existente. Notas e faixas são uma apresentação original dos cálculos internos, não o algoritmo oficial de outra plataforma.

## Organização

- Placar eletrônico com escudos locais seguros, gols, autores/minutos, relógio 00′..90′+ e progresso até o término determinado pelo motor.
- Pausar/Continuar, passo manual, velocidades 1x/2x/4x/Turbo e **Simular Restante** com confirmação cancelável. 1x usa 650 ms/minuto, 2x e 4x dividem esse intervalo; Turbo solicita um minuto a cada 16 ms. Não é promessa de desempenho/tempo real: renderização e throttling podem reduzir a velocidade. Nenhum modo altera RNG ou fórmulas.
- Sub-abas Minha Partida e Jogos da Rodada & Tabela ao Vivo. Placares de todos os jogos e tabela projetada, com variação em relação ao início da rodada. Consultar outro jogo não transfere o controle do próprio clube.
- Desktop organiza campo/fluxo, estatísticas/lances e técnico em colunas; telas intermediárias reduzem colunas. No celular, blocos se empilham com acesso direto aos comandos. Listas longas ficam em áreas delimitadas/expansíveis.

## Campo e decisões

Campo único com as duas equipes espelhadas nas coordenadas de suas formações. Posições são estáticas, não rastreamento/animador físico. O número identifica a vaga, não uma camisa oficial. Energia, gols/cartões/trocas e notas vêm das ações reais. Sem nota antes de jogar; o banco não recebe avaliação fictícia.

Jogadores são botões acessíveis por teclado. O cartão inline mostra nome completo e ações, com fechar/Escape e foco estável entre ticks. Selecionar Substituir este jogador pausa a rodada e prepara a saída no painel. Nas listas, clicar no titular e depois no reserva compatível realiza a troca imediatamente; o formulário Sai/Entra/Confirmar continua como alternativa. Limite de cinco, goleiro, expulsão e não reentrada continuam validados pelo domínio.

Mentalidade, estilo e formação são comandos imediatos. Toda decisão aceita pausa atomicamente a rodada, registra o evento e exibe feedback; Continuar retoma. Dicas são qualitativas de custos/benefícios já existentes, sem inventar percentuais. Controles de arquivo/escalação pré-jogo permanecem bloqueados durante a rodada.

## Estatísticas, fluxo e narração

Comparações usam barras finas com valores e legenda fixos mandante/visitante. Posse/precisão têm escala 0..100 por equipe; contagens/xG usam máximo do par, explicitado no tooltip. Tabela alternativa disponível. Percentuais mostram uma decimal, xG duas, contagens inteiras; barras usam valores não arredondados. Paleta azul/laranja validada em #edf0ed, com rótulos/tabela para compensar aviso de contraste do laranja. Faixas de nota têm número textual além da cor.

Momentum é a série simulada real −100..100, sem probabilidade de gol inventada. Tooltip/seletor/tabela identificam gols, vermelhos e substituições por minuto e jogadores disponíveis. Eventos de minuto zero permanecem no feed, pois não existe ponto zero de momentum.

Feed mostra mais recentes primeiro e preserva a posição de leitura do histórico. Gols e vermelhos têm destaque. Defesa é derivada de chute no alvo sem gol; defesa difícil usa o mesmo limiar de qualidade do motor (0,18), sem atribuir retrospectivamente o goleiro atual a ações antigas. Não se cria novo evento esportivo nem se altera o save.

## Pós-jogo e persistência

Fechamento continua atômico, entre rodadas. O controlador conserva somente em memória o snapshot concluído mais recente para consultar campo, ações, notas/MVP e placares, sem bloquear exportação. Voltar ao Clube é explícito; iniciar outra rodada substitui esse snapshot. Ele não entra no JSON e se perde ao recarregar. Os resultados salvos continuam contendo estatísticas/eventos/notas, não todos os acumuladores individuais; os detalhes históricos disponíveis continuam em Competições.

A classificação parcial é uma projeção pura (`liveStandings.ts`) sobre os placares, nunca grava resultados parciais. O regulamento/tie-break é o existente. Não adiciona lesões, negociações, treino ou temporadas novas.

## Verificação

Testes de tabela verificam imutabilidade, projeção, variação de posições e igualdade com fechamento sem duplicação. Testes Edge da central cobrem placar/progresso, velocidades/Turbo, troca de abas, pausa automática, confirmação cancelada, fechamento/save, campo/cartão/troca rápida e 375 px. Ver resultados efetivamente executados e limitações em PROGRESSO.md. Outros navegadores, celular físico e leitores de tela não são presumidos validados.
