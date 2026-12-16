# Experimento de atributos — 16/12/2026

## Método e limites

Execução: `node --import tsx scripts/experiment-attributes.ts`. Implementação em `scripts/experiment-attributes.ts`, fixtures independentes sem dataset/saves pessoais. São **400 partidas completas**,200 por perfil, até95min, mesmas200 seeds uint32 fixas pareadas, campo neutro, IA desligada,3 atacantes titulares alterados, mesmo rival65. Equipe tratada usa Pressão alta/Ofensiva. Os nomes “Yuri Alberto” e “Messi” são **rótulos de perfis sintéticos inventados**, não avaliações reais dos jogadores. O balanço é provisório e não validado por dados empíricos.

Ambos os vetores têm overall76 calculado na posição FW. Pressionador24anos: marcação94/desarme94/fôlego95/explosão92/finalização76/drible62/visão64/armação62/passe68. Técnico34anos: marcação20/desarme20/fôlego30/explosão55/finalização96/drible96/visão96/armação95/passe94. Somente atributos periféricos foram ajustados para a mesma nota: o script imprime todos os18 valores e as seeds. Mesmo overall arredondado não significa mesmo vetor. Idade/fôlego variam juntos neste contraste; o ensaio de recebimento também iguala idade/energia para isolar a contribuição técnica.

## Resultados finais após revisão, aos95 minutos

Ações abaixo são a **soma dos três FW titulares por partida**, incluindo minutos reais antes de eventual expulsão. Energia é média por jogador.

| Métrica por jogo | Pressionador sintético | Técnico sintético |
|---|---:|---:|
| Desarmes | 6,210 | 0,400 |
| Interceptações | 28,760 | 2,280 |
| Recuperações altas ofensivas | 7,745 | 0,745 |
| Chutes FW, incluindo bloqueados | 16,665 | 15,840 |
| Gols FW | 3,045 | 2,465 |
| Passes-chave FW | 7,045 | 8,920 |
| xG criado por FW | 1,1381 | 1,4194 |
| Conversão observada gols/chutes | 18,27% | 15,56% |

O perfil pressionador produziu mais ações defensivas reais e recuperações no ataque. O técnico criou mais chances para colegas. **A amostra não mostrou conversão observada maior do técnico**; não se deve declarar o contrário. Sua fraqueza aérea e menor explosão coexistem com finalização superior, e a mistura de chances/volume também muda. Esses perfis ofensivos extremos produzem muitos gols; os números não são calibração de liga real nem garantia de equilíbrio competitivo final.

## Curva energética — até90 minutos

| Minuto | Pressionador24/fôlego95 | Técnico34/fôlego30 |
|---|---:|---:|
| 0 | 100,0000 | 100,0000 |
| 15 | 95,1317 | 90,6732 |
| 30 | 90,3686 | 81,4470 |
| 45 | 85,5775 | 72,1321 |
| 60 | 80,7951 | 62,8615 |
| 75 | 75,8446 | 53,2193 |
| 90 | 70,6346 | 42,9331 |

| Custo por FW até90 | Pressionador | Técnico |
|---|---:|---:|
| Consumo passivo acumulado | 22,4852 | 46,4528 |
| Pancadas observadas (proxy8/evento) | 0,0000 | 0,0267 |
| Residual atribuído a ações, sem pancadas | 6,8802 | 10,5875 |
| Uma ação de pressão | 0,2015 | 0,4126 |
| Um sprint | 0,3492 | 0,7152 |
| Uma disputa de desarme | 0,1477 | 0,3026 |

O custo de ações é positivo mesmo com alto fôlego. Não há telemetria de **tentativas** de pressão/sprint/desarme: o residual é a queda observada menos custo passivo conhecido e pancadas registradas (proxy8 pontos/evento injury; exato sem piso0), não uma contagem inventada a partir dos eventos bem-sucedidos. Custos unitários vêm de `actionEnergyCost`. Nenhum atleta-minuto atingiu energia0 nessa amostra; se atingisse, o residual seria truncado pelo piso e não reconstruiria toda demanda. A curva acompanha todos os3 titulares inclusive quem sair, não somente sobreviventes em campo.

## Recebimento controlado e conversão condicional

Ensaio adicional com200 primeiros episódios na zona ofensiva, energia100, tática Construção apoiada/Equilibrada, sem pressão/saída anterior e lendo apenas a primeira sequência:

| Totais dos200 episódios | Pressionador | Técnico |
|---|---:|---:|
| Chutes FW | 37 | 38 |
| Gols FW | 4 | 4 |
| Passes-chave FW | 16 | 24 |
| xG criado FW | 1,9714 | 3,3124 |

Igualar técnico à idade24 manteve esses totais. A amostra de37/38 chutes é pequena e também **não sustenta superioridade de conversão observada** (10,81% contra10,53%).

Comparação da probabilidade condicional pela função **real usada no motor**, `shotConversionProbability`, para a mesma qualidade0,18, goleiro65 e energia100:

| Entrega da mesma chance | Pressionador | Técnico |
|---|---:|---:|
| Bola rolando (finalização/explosão) | 19,7531% | 20,0930% |
| Cabeceio (cabeceio/força) | 19,2032% | 17,1726% |

O técnico tem melhor chance condicional em bola rolando, mas não no cabeceio. Não foi duplicada uma fórmula no teste nem alterado o motor para impor vitória na amostra. Contrafactual separado finalização20 versus99 mantém atleta, idade, energia, qualidade e oportunidade, verificando no motor real que finalização maior aumenta conversão. Contrastes de reflexo e defesa de pênalti do goleiro também usam oportunidades pareadas. Os ensaios de finalização/reflexo foram ampliados de200 para2000seeds após empates amostrais de4gols; as expectativas de superioridade permaneceram estritas, sem mudar o motor.

## Revisão e testes

A revisão independente reproduziu e corrigiu sete falhas: falta defensiva teletransportando a bola; ausência das pancadas; imunidade a falta após reinício/recuperação alta; atributos de criador diferente do registrado; goleiro especialista/zagueiro de escanteio excluídos; IA escolhendo reserva exausto; soma indevida das faixas de desfechos. Cada mecanismo recebeu regressão; a rechecagem confirmou os sete reparos. Os números acima foram repetidos no motor corrigido e substituem os resultados anteriores à revisão enviados como primeira versão deste relatório.

Treze testes focados do novo motor e sete regressões de revisão executados: determinismo rápido/ao vivo, serialização/pureza, conciliação causal, pressão dos FW, criatividade e probabilidade recebida, finalização, passe/saída, pênalti/especialista/goleiro, reflexos, faltas/cabeceio, expulsão, cinco trocas/energia do banco, custos de ações e relógio de participação do reserva. Testes de pesos/648jogadores, desenvolvimento e persistência ficam em arquivos próprios. Resultados globais de testes/build/navegador e publicação são registrados em `PROGRESSO.md`.
