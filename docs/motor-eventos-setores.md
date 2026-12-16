# Motor causal por setores — events-1

## Contratos e compatibilidade

O motor é TypeScript puro em src/domain, sem React, DOM, relógio de parede, I/O ou Math.random. randomStep é a única fonte de aleatoriedade. Não foi lido/copiado código das referências antigas. As fórmulas e notas são originais e provisórias, não o algoritmo ou avaliações de serviço proprietário.

A API startDetailedMatch usa events-1 por padrão; simulationModel:'legacy' preserva o cálculo detalhado anterior em legacyMatchEngine.ts. Snapshots/carregamentos antigos sem simulationModel continuam no modelo anterior. migrateCareer, invocado com ativação explícita na UI, cria novas carreiras detalhadas com simulationModel:'events-1'. Importar um save não migra silenciosamente suas regras. mvp-1/game.ts e seus hashes continuam como antes. engineVersion detailed-1 e schemas 2/3 permanecem o envelope compatível; simulationModel identifica o algoritmo interno. Resultados mantêm sua própria marca, permitindo histórico misto sem reescrever jogos concluídos.

## Sequência causal

Cada minuto contém dois episódios de posse. O primeiro controle é disputado por meio-campo, número de jogadores, plano tático e mando moderado. Perdas e desarmes definem o próximo controlador/zona; faltas reiniciam com bola parada; desvio/defesa pode produzir escanteio/rebote. Gol dá saída no meio ao adversário; chute para fora dá tiro de meta, defesa sem rebote/escanteio mantém o goleiro rival com a bola. Esses reinícios não recebem o bônus de criação/qualidade de escanteio ou falta. Não são sorteados posse, falta e gol como contadores independentes.

1. Recuperação/disputa registra recovery e, em recuperação alta, interception. O plano de pressão altera a zona onde começa a sequência.
2. Progressão entre defesa, meio e ataque exige passes completos e superar o setor/pressão rival. Passe errado ou desarme termina a sequência e gera turnover. Bola longa pula o setor intermediário, perdendo precisão/controle.
3. Criação usa passe/saída/movimentação por setores, nunca finalização. Cada chance tem xG próprio, entre 0,04 e 0,65, por tipo de ataque, espaço/compactação e movimento. Contra-ataque reduz volume e explora transições, sobretudo diante de exposição ofensiva. Posse/tiki-taka circulam mais, mas enfrentam bloqueio de espaços contra bloco baixo.
4. Conversão aplica finalização efetiva contra goleiro efetivo à qualidade recebida. xG é qualidade da oportunidade, não a probabilidade pós-ajuste individual. Uma tentativa emite UM evento goal OU shot, com outcome goal/save/offTarget/blocked. Não há duplicação de chute ou gol.

Passes de criação, gols, assistências, defesa, cartões e ações individuais são registrados na mesma cadeia. Assistente corresponde ao passe de criação registrado. Lesão nesta etapa significa somente uma pancada leve durante falta que reduz energia; não há afastamento persistente, diagnóstico médico ou jogador marcado ficticiamente como lesionado por vários jogos.

## Parâmetros e táticas

matchBalance.ts centraliza perfil probabilístico, parâmetros de intensidade/curva física, modificadores e pesos das notas. As tabelas antigas foram extraídas sem alterar seus valores; perfis novos usam coeficientes próprios. tactics.ts define cinco formações e coordenadas normalizadas, cinco mentalidades e sete estilos com resumos MENTALITY_TRADEOFFS/STYLE_TRADEOFFS usados pela UI. Mais agressividade cobra espaço e energia; mais controle cobra circulação e menor verticalidade; bloco baixo protege a área mas abdica de território/criação. Não há multiplicador geral de vitória.

getEffectivePlayerAttributes é o único ponto de redução dos atributos por energia/posição no modelo novo. Com energia100 preserva atributos; energia0 retém50%; inadequação posicional usa0,8. Agregações de setor não reaplicam fadiga global. O atributo stamina controla consumo, não altera a chance em uma segunda penalidade. O perfil anterior mantém sua curva histórica65..100%.

Reputação, nome, divisão/level e prestígio do clube não entram na matemática de campo. Contexto do resultado fornece competição e força relativa inicial por atributos para módulos futuros fora do motor.

## Estado, decisões e IA

Decisões não consomem RNG. Alterar tática, retirar expulso ou substituir muda as forças disponíveis para a sequência seguinte. Até cinco trocas, sem reentrada; banco entra com100 de energia, goleiro somente no slot de goleiro. Expulsão deixa o denominador setorial com vaga e reduz a capacidade de disputar o controle, sem multiplicador oculto de resultado.

A IA revisa a cada cinco minutos e após gol/expulsão/pancada: placar/tempo, comparação de força e banco, energia crítica ou amarelo em fase de risco. Perder no fim aumenta risco; vencer permite circulação se mais forte ou bloco se inferior. Ela nunca dirige automaticamente o clube gerenciado. Acréscimos3..7 são fixados com RNG no início; não há acréscimos dinâmicos no intervalo ou abandono por número mínimo de atletas nesta etapa.

## Telemetria e notas

Eventos fornecem minuto, IDs de equipe/atletas, sequência, setor, fase, tipo de ataque, qualidade/desfecho e descrição base. Narração apenas apresenta isso. Contadores conciliam com os eventos: tiros = alvo + fora + bloqueados; defesas = tiros adversários no alvo − gols; passes completos/tentados e cartões são ações reais. Posse acumula duração relativa dos episódios e passes, normalizada por minuto. Momentum usa recuperações, progressões e chances efetivas do minuto, sem ruído ou resultado pré-escolhido.

ratings.ts mantém notas originais3..10/uma decimal, por ações cumulativas, incluindo gols/assistências, criação/xG convertido, desperdício, passe, defesa, interceptações/desarmes, cartões e gols sofridos para defesa/goleiro. xG criado/convertido tem peso secundário saturado. Reserva sem minutos não disputa MVP; desempate determinístico por ID. Não há bônus aleatório de nota nem herança da reputação.

## Save compacto e segurança

O arquivo continua limitado a32MB (clássico8MB). Resultados events-1 transportam recovery/pass/progression/turnover em packedEvents com tuplas indexadas e dicionários locais. Não é descarte: o decode reconstrói exatamente eventos/ordem/IDs/campos antes da validação. Eventos decisivos continuam objetos em events. Consumidores devem usar o codec público para ler a história integral; JSON.parse sozinho não expande circulação.

O decoder verifica tuplas/índices/dicionários, limite de600.000 eventos empacotados e100MB expandidos, relações por proprietário histórico, sequência iniciada por recuperação, progressão, ausência de chute após perda, assistência vinculada ao passe de criação, cartão/pancada precedido por falta (cartão do mesmo infrator), partição de tiros, passes, xG, cartões, momentum/MVP e totais da carreira. Save legado não recebe packing. Partida parcial segue como snapshot interno, sem importação pública/autosave.

## Calibração e limites

A suíte tests/matchEngine.test.ts usa200 seeds fixas por cenário, equipes sintéticas, IDs/bancos independentes, campo neutro e IA desligada para isolar mecanismos. Mede paridade, hierarquia invertida, atributos por função, expulsão controlada, energia/trocas aos60, estilos e distribuições. Trocas com energia30 são comparadas na janela60..95 por diferenças de contadores, não por totais anteriores. Faixas são tolerâncias comportamentais amplas, não ajuste a uma liga real nem garantia de equilíbrio competitivo final. Não transformar o resultado de uma amostra em probabilidade exata universal.

Resultados efetivamente executados, números finais e limites ficam em [Relatório de calibração](relatorio-calibracao-events-1.md) e em PROGRESSO.md. Antes da revisão passaram 98 testes e 14 cenários Edge em cada ambiente. Após as três correções da revisão passaram 101 testes de domínio/importação (zero ignorados), build/tipagem, smoke HTML e novamente 14 cenários Edge em desenvolvimento e 14 em produção, sequenciais e sem edições concorrentes. Nenhuma aprovação é inferida da mera existência de testes.
