# Calibração do motor events-1 — 16/12/2026

## Método e execução

Execução final: npm test, 98/98 testes aprovados, zero ignorados, com a fonte externa de importação disponível. A bateria comportamental de tests/matchEngine.test.ts contém 28 cenários × 200 partidas = 5.600 simulações. Cada cenário reutiliza a mesma lista fixa de sementes (base 0x51f15e, passo 0x9e3779b1), campo neutro, IA desligada e equipes sintéticas para isolar efeitos. Encerramento controlado aos 95 minutos. Alguns cenários repetem a referência para comparações pareadas; não são 5.600 amostras independentes de uma população real.

Não é uma calibração empírica de campeonato oficial. Os intervalos de aceitação são comportamentais, amplos e provisórios. Não se pode inferir uma probabilidade universal de vitória destes 200 jogos. A bateria não demonstra que todo confronto tático esteja equilibrado.

## Resumo

- Paridade 65×65: 2.75 gols, 21.16 finalizações e 2.89 xG por jogo; 0×0 em 7.0% e diferença de pelo menos quatro gols em 2.0%. Vitórias/empates/derrotas do lado A: 35.5% / 27.0% / 37.5%.
- Hierarquia 85×45: o mais forte venceu 95.0%; invertendo os lados, 89.0%. As vitórias do mais fraco foram 2.5% e 5.0% respectivamente.
- Finalização 30→95 nos atacantes: conversão de 10.1% para 15.4%, com volume de 10.61 para 10.66 chutes (0.5%). Finalização não é usada para criar ataques.
- Goleiro 30→95: gols sofridos 1.69→1.17 (-30.9%), com chutes adversários 10.54→10.56.
- Expulsão controlada antes do primeiro minuto: posse 49.99%→42.67%, chutes 10.62→7.68, vitórias 35.5%→24.5% e xG adversário 1.45→1.77.
- Cinco trocas aos 60 com titulares em energia 30: na janela 60→95, chutes 3.08→3.64 (18.4%) e xG 0.39→0.52 (30.6%). Energia final média dos atletas em campo: 17.43→49.35. Ambos os ramos partem do mesmo histórico/RNG aos 60; os contadores anteriores são subtraídos.
- Pressão alta versus bloco baixo, cada um contra a referência: 21.25 versus 0.92 recuperações ofensivas, energia final 61.11 versus 68.28.
- Contra adversário ofensivo/pressão alta: contra-ataque reduz volume 9.23→6.29, mas aumenta xG/chute 0.271→0.320 (18.4%). Isso não implica mais vitórias: 49.5%→34.0%.
- Todos os cenários terminaram com zero falhas nos invariantes instrumentados. Na paridade, notas observadas 4,0–10,0; apenas 0.1% das notas chegaram ao teto.

## Todos os cenários

A/B são os lados sintéticos, sem bônus de mando. Gols, chutes e xG são totais por partida; posse/chutes A e xG B permitem auditar mecanismos. Nas duas últimas linhas os contadores/placares são somente da janela 60→95, não do jogo inteiro.

| Cenário | Jogos | Gols | Chutes | xG | 0×0 | Margem ≥4 | V A | Empate | V B | Posse A | Chutes A | xG B |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| parity-65-v-65 | 200 | 2.75 | 21.16 | 2.89 | 7.0% | 2.0% | 35.5% | 27.0% | 37.5% | 49.99% | 10.62 | 1.45 |
| hierarchy-85-v-45 | 200 | 4.12 | 23.61 | 3.49 | 1.5% | 38.0% | 95.0% | 2.5% | 2.5% | 61.22% | 17.80 | 0.68 |
| hierarchy-45-v-85 | 200 | 3.81 | 24.18 | 3.55 | 2.5% | 29.0% | 5.0% | 6.0% | 89.0% | 38.95% | 6.21 | 2.83 |
| midfield-passing-30 | 200 | 2.49 | 20.41 | 2.80 | 8.0% | 4.0% | 29.5% | 27.5% | 43.0% | 45.52% | 8.80 | 1.60 |
| midfield-passing-95 | 200 | 2.88 | 22.18 | 3.05 | 6.5% | 6.5% | 47.0% | 28.0% | 25.0% | 54.00% | 12.32 | 1.37 |
| forward-finishing-30 | 200 | 2.46 | 21.11 | 2.89 | 9.5% | 2.5% | 27.5% | 31.0% | 41.5% | 49.97% | 10.61 | 1.44 |
| forward-finishing-95 | 200 | 3.04 | 21.14 | 2.89 | 6.0% | 3.5% | 41.5% | 25.5% | 33.0% | 49.93% | 10.66 | 1.44 |
| goalkeeping-30 | 200 | 3.04 | 21.07 | 2.88 | 6.0% | 4.0% | 29.5% | 26.5% | 44.0% | 49.92% | 10.53 | 1.44 |
| goalkeeping-95 | 200 | 2.49 | 21.18 | 2.90 | 8.0% | 2.5% | 41.0% | 29.5% | 29.5% | 49.94% | 10.62 | 1.45 |
| defending-30 | 200 | 2.96 | 21.89 | 3.18 | 4.0% | 4.5% | 28.5% | 23.5% | 48.0% | 49.42% | 10.11 | 1.80 |
| defending-95 | 200 | 2.50 | 20.06 | 2.65 | 4.5% | 5.0% | 39.0% | 26.0% | 35.0% | 50.30% | 10.57 | 1.19 |
| style-possession | 200 | 2.83 | 20.13 | 2.71 | 5.5% | 5.0% | 17.0% | 24.5% | 58.5% | 53.02% | 7.13 | 1.73 |
| style-longBall | 200 | 3.68 | 24.84 | 3.76 | 2.5% | 6.5% | 33.5% | 23.5% | 43.0% | 44.95% | 15.62 | 1.82 |
| style-counter-circulation | 200 | 3.17 | 18.19 | 3.28 | 4.0% | 7.0% | 44.5% | 22.0% | 33.5% | 44.84% | 7.13 | 1.54 |
| style-possession-v-counter-baseline | 200 | 2.83 | 20.13 | 2.71 | 5.5% | 5.0% | 17.0% | 24.5% | 58.5% | 53.02% | 7.13 | 1.73 |
| style-tikiTaka-v-counter-baseline | 200 | 2.77 | 19.61 | 2.76 | 7.0% | 3.0% | 20.5% | 24.5% | 55.0% | 54.65% | 7.45 | 1.70 |
| buildUp-v-attacking-highPress | 200 | 4.56 | 25.23 | 4.70 | 0.5% | 9.0% | 49.5% | 19.5% | 31.0% | 47.93% | 9.23 | 2.20 |
| counter-v-attacking-highPress | 200 | 4.26 | 23.51 | 4.44 | 1.0% | 8.5% | 34.0% | 20.5% | 45.5% | 42.82% | 6.29 | 2.43 |
| style-highPress | 200 | 3.92 | 23.28 | 4.09 | 2.0% | 9.0% | 33.0% | 19.5% | 47.5% | 51.41% | 13.96 | 2.20 |
| style-lowBlock | 200 | 2.30 | 19.97 | 2.54 | 9.0% | 2.0% | 34.0% | 27.0% | 39.0% | 44.70% | 8.84 | 1.32 |
| mentality-ultraAttacking | 200 | 4.41 | 23.33 | 4.57 | 1.0% | 14.0% | 26.0% | 16.0% | 58.0% | 50.74% | 13.25 | 2.75 |
| mentality-ultraDefensive | 200 | 1.94 | 16.91 | 2.06 | 9.0% | 2.5% | 25.0% | 25.5% | 49.5% | 47.37% | 5.47 | 1.31 |
| eleven-from-kickoff | 200 | 2.75 | 21.16 | 2.89 | 7.0% | 2.0% | 35.5% | 27.0% | 37.5% | 49.99% | 10.62 | 1.45 |
| ten-after-controlled-red-minute0 | 200 | 2.65 | 19.86 | 2.82 | 5.5% | 6.5% | 24.5% | 22.0% | 53.5% | 42.67% | 7.68 | 1.77 |
| initial-energy-30 | 200 | 2.88 | 21.54 | 3.05 | 5.0% | 14.0% | 13.5% | 16.5% | 70.0% | 43.86% | 7.79 | 2.08 |
| initial-energy-100 | 200 | 2.75 | 21.16 | 2.89 | 7.0% | 2.0% | 35.5% | 27.0% | 37.5% | 49.99% | 10.62 | 1.45 |
| last30-energy30-no-subs | 200 | 1.10 | 7.63 | 1.06 | 31.0% | 1.0% | 15.5% | 39.0% | 45.5% | 45.56% | 3.08 | 0.67 |
| last30-energy30-five-subs-at60 | 200 | 1.13 | 7.57 | 1.07 | 31.5% | 0.0% | 23.5% | 45.0% | 31.5% | 49.87% | 3.64 | 0.56 |

## Ajustes feitos e limites

A primeira calibração produziu volume/força excessivos: reduziram-se as bases de chances/bola parada/faltas e amorteceram-se escalas de atributos. A posse passou a usar duração real da circulação. O teste de contra-ataque exigiu bônus de qualidade somente na transição; o de expulsão exigiu que ausência de jogadores reduzisse disputa, progressão e apoios. Esses mecanismos foram alterados sem reduzir as faixas de aceitação dos testes. Não há multiplicador de resultado nem dupla penalidade de fadiga.

Posse/tiki-taka têm circulação maior, mas nesta bateria isolada venceram somente 17,0%/20,5% contra a referência: não confundir controle de bola com superioridade; o balanço tático exige acompanhamento posterior. O confronto ofensivo/pressão alta gera mais gols que a paridade (4,56 na referência de saída), refletindo exposição; não foi aplicado teto artificial de gols. A hierarquia extrema gera muitas goleadas (38%/29% com margem ≥4), diferente da amostra de paridade.

O teste de reputação altera nomes/prestígio/porte/overall mantendo IDs e atributos e compara o resultado completo; o de determinismo compara avanço minuto a minuto com conclusão instantânea, incluindo eventos, RNG, estatísticas, momentum e notas. Compatibilidade mvp-1, snapshots antigos e save legado permanecem cobertos. O teste de temporada de 38 rodadas exporta e reimporta o save detalhado com compactação sem perda.

Limites funcionais: pancadas são leves e não geram afastamento persistente; acréscimos são sorteados no início; campo 2D é representação posicional, não física; não existe abandono automático por mínimo de atletas; saves somente entre rodadas. Não foi copiado código de referencias/footbras-legado.
