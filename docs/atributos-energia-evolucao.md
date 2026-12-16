# Atributos individuais, energia e evolução — attributes-1

## Ativação e compatibilidade

`attributes-1` é um modelo explícito e opt-in do motor detalhado. Na interface React, ative primeiro o motor detalhado e depois **Ativar atributos individuais**, aceitando a confirmação. Cancelar preserva a carreira. Importar um save não ativa regras novas. `mvp-1`, `legacy` e `events-1` continuam com sua matemática e sequência de RNG anteriores; resultados concluídos conservam seu próprio modelo. A ativação não reescreve partidas nem `origin`. O HTML mínimo permanece exclusivamente clássico.

As regras são TypeScript puro, sem React/DOM/I/O, em `src/domain/attributes.ts`, `energy.ts`, `development.ts` e `attributeMatchEngine.ts`. `matchEngine.ts` despacha pelo modelo. Não foi copiado nem executado material de `referencias/footbras-legado/`.

## Dados, geração e posições

A fonte inspecionada oferece `GK/CB/FB/MF/FW`, idade, potencial1..10 e dois traits, não 18 atributos medidos. O importador histórico permanece compatível: os cinco atributos e o overall de teste originais não são substituídos. A geração ocorre ao ativar/materializar o modelo, inclusive para saves antigos sem a camada individual. Dados de origem e arquivos locais ignorados não são modificados nem publicados.

Todos os jogadores, incluindo goleiros e atacantes, possuem os mesmos18 valores entre1 e99: finalização, passe, armação, visão de jogo, drible, velocidade, desarme, marcação, força, fôlego, explosão, reflexo, defesa de pênalti, saída de bola, cruzamento, cabeceio, cobrança de pênalti e cobrança de falta. Geração inicial inteira; evolução acumula frações de até seis casas decimais para evitar ganhos binários por rodada. Não são avaliações oficiais dos atletas.

`POSITION_WEIGHTS` declara sete vetores completos, cada um somando1: GK/GOL, CB/ZAG, FB/LAT, DM/VOL, MF/MEI, WG/PON/EXT e FW/ATA. VOL e ponta são avaliações alternativas, não novas posições inventadas na base. `calculateOverall` e `calculatePositionalOverall` usam esses pesos, sem penalidade global arbitrária por improvisação. ATA tem peso zero para reflexo/defesa de pênalti. A interface nova deriva o overall dos18 atributos; o número histórico não é uma segunda fonte.

`generatePlayerAttributes(player, seed)` usa PRNG determinístico por versão, seed e ID; combina posição, força-base de teste, idade e somente os14 traits observados: crossing, dribbling, finishing, heading, marking, pace, passing, penalty-saving, playmaking, positioning, reflexes, rushing-out, stamina e tackling. Traits desconhecidos são neutros e duplicatas não acumulam. Potencial não define a força inicial. Há arquétipos por posição, incluindo atacante de área, móvel/pressionador e técnico/cadenciado. O vetor é recentrado mantendo diferenças e limites até atingir overall original±1. Nome/reputação do clube não concedem bônus.

## Motor causal

Cada minuto tem dois episódios; rápido e acompanhado executam exatamente os mesmos passos com `randomStep`, sem RNG da interface.

- Pressão é confronto entre a primeira linha (atacantes/meias nos slots avançados) e a saída rival. Marcação/desarme/velocidade/explosão/fôlego do executor enfrentam saída de bola/passe/visão do construtor. Pressão e mentalidade avançada aumentam tentativas/risco, não um bônus universal de vitória. Interceptações altas geram recuperação real e transição curta de maior perigo.
- Saída prioriza goleiro/zagueiros e seus atributos de construção. Progressão exige passes completos e superar uma disputa; passe interceptado/desarme gera perda causal. Atacantes podem receber ações defensivas reais e notas correspondentes.
- Criação central usa armação/visão/passe/drible; a lateral combina velocidade/explosão/drible/cruzamento com cabeceio/força do finalizador. Qualidade da chance é separada da conversão.
- Bola rolando usa finalização/explosão, jogo aéreo cabeceio/força, contra reflexo do goleiro. `shotConversionProbability` é a função condicional usada pelo motor e pelos ensaios, recebendo atributos já efetivos; não reaplica fadiga.
- Faltas mantêm a zona onde ocorreram: defesa/meio exigem progressão normal; não teletransportam a bola à área. Reinícios comuns são consumidos ao colocar a bola em jogo; um ataque vindo de tiro de meta ou recuperação alta pode sofrer falta na área. Falta ofensiva pode conceder pênalti na próxima sequência, nunca um sorteio independente de gol. Melhor cobrança de pênalti disponível enfrenta defesa de pênalti/reflexo. Falta direta escolhe o especialista em falta; lateral produz cruzamento. Cobranças diretas/pênaltis não recebem assistência fictícia. `delivery` distingue openPlay/header/penalty/directFreeKick/crossFreeKick.
- Gol reinicia com saída rival; fora com tiro de meta; defesa com bola do goleiro ou escanteio/rebote real. Cartão permanece vinculado à falta do infrator e assistência ao passe criador. Cinco trocas, sem reentrada; reservas preservam sua energia real de carreira ao entrar, sem recarga gratuita. IA considera placar/tempo e overall efetivo na função do reserva, exigindo melhora sobre o atleta retirado; não troca cansado por reserva exausto apenas por força-base. Goleiro especialista pode cobrar pênalti/falta, e zagueiro pode finalizar escanteio. Criador e finalizador são distintos antes do cálculo da chance. Desfechos bloqueio/defesa/fora particionam a massa de não gols, sem ultrapassar1 ao combinar probabilidades.

Coeficientes provisórios específicos ficam em `ATTRIBUTE_BALANCE`; táticas secundárias reutilizam as tabelas documentadas. Nenhuma moral, clima, condição oculta ou prestígio fictício foi acrescentado. Não há abandono por mínimo de atletas, lesões persistentes ou movimento físico animado. Os critérios não foram ajustados a estatísticas empíricas de futebol.

## Energia

`getEffectivePlayerAttributes` de `energy.ts` é o único redutor de atributos do modelo novo. Energia100 preserva os valores. A curva não linear reduz fortemente velocidade/explosão/força, moderadamente ações técnicas/defensivas e pouco visão/cobranças. Não existe segunda multiplicação global por energia nos setores, xG ou conversão. A API homônima histórica em `tactics.ts` continua somente no `events-1` congelado.

Consumo passivo depende de fôlego, intensidade e minutos efetivamente jogados pelo atleta (não relógio da partida para um reserva). Pressionar, correr e disputar desarme cobram energia extra de quem executa, mesmo se a ação falhar. Alto fôlego diminui significativamente o custo e melhora recuperação. Auge22..28, aumento gradual após28/31 e pequena oscilação jovem estável por ID; goleiros consomem menos. Sem sorteios ocultos por minuto.

Entre rodadas, a agenda provisória oferece três dias uma única vez por rodada, agora recuperando por fôlego/idade no novo modelo. Modelos anteriores mantêm seus24 pontos históricos. Não há descanso repetível por clique.

## Desenvolvimento

Seis focos: Equilibrado, Ofensivo/Finalização, Armação/Passe, Defesa/Pressão, Físico/Fôlego e Goleiros. O clube gerenciado escolhe o foco na aba Elenco; outros clubes usam Equilibrado. Alterar foco fica bloqueado durante rodada/pausa; o fingerprint também impede fechar uma sessão sobre outra carreira.

Ao fechar uma rodada atomicamente, `developPlayer` recebe minutos e nota realmente produzidos. Jovens com minutos/boas notas/foco crescem mais; reservas ainda treinam, sem inventar participações. Teto derivado de potencial1..10 e ID é determinístico e nunca força regressão de quem já está acima. Físicos atingem auge mais cedo e declinam30+; técnicos/mentais mantêm ganho até33 e queda lenta após34; reflexo/defesa de pênalti/saída de goleiro mantêm longevidade até35. Valores são limitados1..99 e o overall recalculado.

`attributeDevelopment.players` guarda valores atuais, último delta de cada atributo e overallDelta. A ficha apresenta os18 valores e a última variação; não há histórico médico/treino inventado. `phase:'season'` é API agregada de38 períodos para consumidores futuros, **alternativa**, não bônus somado às38 evoluções já aplicadas. O chamador controla idade/aniversário. Não há nova temporada jogável/calendário seguinte, acesso/rebaixamento ou envelhecimento automático integrado nesta entrega.

## Persistência e economia

Envelopesv2/v3 conservados com marca explícita `simulationModel:'attributes-1'` e mapa adicional versionado. Codec valida roster exato,18 chaves, limites/precisão, foco/modelo/deltas; resultado causal valida sequência, passes, chute, criador, falta/cartão, cobrança e estatísticas. Circulação continua empacotada sem perda, limite32MB, expansão limitada antes da validação. Sem save público de partida parcial.

`currentClubs` projeta atributos evoluídos sobre propriedade atual; `origin` nunca muda. Compras e custos financeiros continuam ancorados à força-base histórica para não invalidar transferências assinadas nem recalibrar silenciosamente o sistema econômico fora deste pedido. A transferência conserva o vetor do jogador; treino seguinte acompanha clube atual.

## Reprodução e validação

Testes: `tests/attributes.test.ts`, `energy.test.ts`, `development.test.ts`, `attributeIntegration.test.ts`, `attributeMatchEngine.test.ts` e `tests/browser/attributes.spec.ts`. Experimento reproduzível: `node --import tsx scripts/experiment-attributes.ts`. Usa200 seeds pareadas por perfil, campo neutro, IA desligada e perfis inteiramente sintéticos chamados “Yuri Alberto” e “Messi” apenas como rótulos do experimento pedido; não são avaliações reais.

Números finais executados, curva de energia e limitações ficam em [relatorio-experimento-atributos.md](relatorio-experimento-atributos.md); validação global e estado de publicação em `PROGRESSO.md`. Testes existentes não são considerados aprovados sem execução nesta tarefa.
