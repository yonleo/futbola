# Calibração do motor events-1 — 16/12/2026

## Método e execução

Execução final: npm test, 101/101 testes aprovados, zero ignorados, com a fonte externa de importação disponível. A bateria comportamental de tests/matchEngine.test.ts contém 28 cenários × 200 partidas = 5.600 simulações. Cada cenário reutiliza a mesma lista fixa de sementes (base 0x51f15e, passo 0x9e3779b1), campo neutro, IA desligada e equipes sintéticas para isolar efeitos. Encerramento controlado aos 95 minutos. Alguns cenários repetem a referência para comparações pareadas; não são 5.600 amostras independentes de uma população real.

Não é uma calibração empírica de campeonato oficial. Os intervalos de aceitação são comportamentais, amplos e provisórios. Não se pode inferir uma probabilidade universal de vitória destes 200 jogos. A bateria não demonstra que todo confronto tático esteja equilibrado.

## Resumo

- Paridade 65×65: 2.79 gols, 21.20 finalizações e 2.90 xG por jogo; 0×0 em 6.0% e diferença de pelo menos quatro gols em 3.0%. Vitórias/empates/derrotas do lado A: 36.5% / 28.0% / 35.5%.
- Hierarquia 85×45: o mais forte venceu 89.5%; invertendo os lados, 89.5%. Vitórias do mais fraco: 1.5% e 1.0% respectivamente.
- Finalização 30→95 nos atacantes: conversão de 11.2% para 15.5%, com volume de 10.49 para 10.50 chutes (0.0%). Finalização não é usada para criar ataques.
- Goleiro 30→95: gols sofridos 1.81→1.23 (-32.0%), com chutes adversários 10.76→10.83.
- Expulsão antes do primeiro minuto: posse 49.64%→44.64%, chutes 10.48→7.57, vitórias 36.5%→24.0% e xG adversário 1.47→1.77.
- Cinco trocas aos 60 com titulares em energia 30: na janela 60→95, chutes 2.85→3.61 (26.9%) e xG 0.35→0.51 (43.8%). Energia final média: 17.43→49.48. Ambos os ramos partem do mesmo histórico/RNG aos 60; os contadores anteriores são subtraídos.
- Pressão alta versus bloco baixo, cada um contra a referência: 19.82 versus 0.82 recuperações ofensivas, energia final 61.12 versus 68.27.
- Contra adversário ofensivo/pressão alta: contra-ataque reduz volume 9.07→6.26, mas aumenta xG/chute 0.269→0.313 (16.5%). Vitórias: 48.0%→36.5%; qualidade por chance não garante mais vitórias.
- Todos os cenários sem falhas nos invariantes instrumentados. Na paridade, notas observadas 4.1–10.0; 0.11% das notas chegaram ao teto.

## Todos os cenários

A/B são os lados sintéticos, sem bônus de mando. Gols, chutes e xG são totais por partida; posse/chutes A e xG B permitem auditar mecanismos. Nas duas últimas linhas os contadores/placares são somente da janela 60→95, não do jogo inteiro.

| Cenário | Jogos | Gols | Chutes | xG | 0×0 | Margem ≥4 | V A | Empate | V B | Posse A | Chutes A | xG B |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| parity-65-v-65 | 200 | 2.79 | 21.20 | 2.90 | 6.0% | 3.0% | 36.5% | 28.0% | 35.5% | 49.64% | 10.48 | 1.47 |
| hierarchy-85-v-45 | 200 | 4.08 | 23.52 | 3.48 | 2.5% | 43.0% | 89.5% | 9.0% | 1.5% | 57.90% | 17.98 | 0.64 |
| hierarchy-45-v-85 | 200 | 3.90 | 23.20 | 3.43 | 3.5% | 36.0% | 1.0% | 9.5% | 89.5% | 42.15% | 5.76 | 2.77 |
| midfield-passing-30 | 200 | 2.66 | 20.31 | 2.78 | 5.5% | 2.0% | 29.5% | 25.0% | 45.5% | 46.50% | 8.31 | 1.65 |
| midfield-passing-95 | 200 | 2.96 | 22.51 | 3.07 | 5.0% | 7.0% | 50.0% | 23.5% | 26.5% | 53.23% | 13.12 | 1.29 |
| forward-finishing-30 | 200 | 2.58 | 21.22 | 2.90 | 7.5% | 3.5% | 28.0% | 32.0% | 40.0% | 49.69% | 10.49 | 1.47 |
| forward-finishing-95 | 200 | 2.99 | 21.23 | 2.90 | 4.5% | 3.0% | 44.0% | 29.0% | 27.0% | 49.66% | 10.50 | 1.48 |
| goalkeeping-30 | 200 | 3.16 | 21.26 | 2.91 | 4.5% | 5.5% | 28.0% | 27.0% | 45.0% | 49.66% | 10.50 | 1.48 |
| goalkeeping-95 | 200 | 2.60 | 21.29 | 2.91 | 6.5% | 2.0% | 40.5% | 25.5% | 34.0% | 49.60% | 10.46 | 1.49 |
| defending-30 | 200 | 3.07 | 22.23 | 3.22 | 5.0% | 2.5% | 25.5% | 25.0% | 49.5% | 49.62% | 10.25 | 1.83 |
| defending-95 | 200 | 2.56 | 20.37 | 2.65 | 9.5% | 3.5% | 40.0% | 29.0% | 31.0% | 50.11% | 10.80 | 1.19 |
| style-possession | 200 | 2.59 | 19.56 | 2.65 | 4.0% | 3.0% | 22.5% | 23.0% | 54.5% | 53.65% | 7.02 | 1.68 |
| style-longBall | 200 | 3.74 | 25.43 | 3.84 | 0.5% | 3.0% | 43.0% | 21.5% | 35.5% | 44.65% | 15.91 | 1.84 |
| style-counter-circulation | 200 | 3.11 | 18.20 | 3.21 | 4.0% | 7.0% | 34.5% | 25.0% | 40.5% | 46.28% | 6.96 | 1.57 |
| style-possession-v-counter-baseline | 200 | 2.59 | 19.56 | 2.65 | 4.0% | 3.0% | 22.5% | 23.0% | 54.5% | 53.65% | 7.02 | 1.68 |
| style-tikiTaka-v-counter-baseline | 200 | 2.63 | 19.09 | 2.69 | 7.5% | 2.0% | 23.0% | 25.5% | 51.5% | 54.85% | 7.39 | 1.64 |
| buildUp-v-attacking-highPress | 200 | 4.66 | 24.80 | 4.59 | 1.0% | 11.0% | 48.0% | 19.0% | 33.0% | 49.66% | 9.07 | 2.16 |
| counter-v-attacking-highPress | 200 | 4.29 | 23.04 | 4.31 | 1.0% | 6.0% | 36.5% | 20.0% | 43.5% | 46.25% | 6.26 | 2.34 |
| style-highPress | 200 | 4.01 | 23.27 | 4.12 | 2.5% | 7.5% | 30.0% | 22.5% | 47.5% | 50.10% | 13.44 | 2.30 |
| style-lowBlock | 200 | 2.37 | 19.91 | 2.53 | 7.0% | 2.0% | 26.5% | 27.0% | 46.5% | 45.68% | 8.79 | 1.31 |
| mentality-ultraAttacking | 200 | 4.38 | 23.15 | 4.55 | 0.5% | 11.0% | 27.5% | 12.0% | 60.5% | 49.92% | 13.13 | 2.74 |
| mentality-ultraDefensive | 200 | 2.00 | 17.05 | 2.06 | 11.5% | 2.5% | 25.0% | 26.0% | 49.0% | 48.66% | 5.70 | 1.29 |
| eleven-from-kickoff | 200 | 2.79 | 21.20 | 2.90 | 6.0% | 3.0% | 36.5% | 28.0% | 35.5% | 49.64% | 10.48 | 1.47 |
| ten-after-controlled-red-minute0 | 200 | 2.73 | 19.75 | 2.80 | 5.5% | 4.5% | 24.0% | 23.0% | 53.0% | 44.64% | 7.57 | 1.77 |
| initial-energy-30 | 200 | 2.74 | 20.91 | 2.94 | 6.0% | 10.5% | 9.0% | 19.5% | 71.5% | 45.54% | 7.50 | 2.01 |
| initial-energy-100 | 200 | 2.79 | 21.20 | 2.90 | 6.0% | 3.0% | 36.5% | 28.0% | 35.5% | 49.64% | 10.48 | 1.47 |
| last30-energy30-no-subs | 200 | 1.13 | 7.54 | 1.04 | 31.5% | 0.0% | 12.5% | 42.0% | 45.5% | 46.38% | 2.85 | 0.69 |
| last30-energy30-five-subs-at60 | 200 | 1.18 | 7.52 | 1.06 | 31.5% | 0.0% | 18.0% | 47.0% | 35.0% | 49.34% | 3.61 | 0.55 |

## Ajustes feitos e limites

A primeira calibração produziu volume/força excessivos: reduziram-se as bases de chances/bola parada/faltas e amorteceram-se escalas de atributos. A posse passou a usar duração real da circulação. O teste de contra-ataque exigiu bônus de qualidade somente na transição; o de expulsão exigiu que ausência de jogadores reduzisse disputa, progressão e apoios. Esses mecanismos foram alterados sem reduzir as faixas de aceitação dos testes. Não há multiplicador de resultado nem dupla penalidade de fadiga.

Posse/tiki-taka têm circulação maior, mas nesta bateria isolada venceram somente 22.5%/23.0% contra a referência: controle da bola não equivale a superioridade. O confronto ofensivo/pressão alta tem 4.66 gols na referência de saída; não há teto artificial de gols. A hierarquia extrema gera 43.0%/36.0% de diferenças ≥4, diferente da paridade. Balanço provisório, sem demonstrar equilíbrio de toda combinação tática.

O teste de reputação altera nomes/prestígio/porte/overall mantendo IDs e atributos e compara o resultado completo; o de determinismo compara avanço minuto a minuto com conclusão instantânea, incluindo eventos, RNG, estatísticas, momentum e notas. Compatibilidade mvp-1, snapshots antigos e save legado permanecem cobertos. O teste de temporada de 38 rodadas exporta e reimporta o save detalhado com compactação sem perda.

Limites funcionais: pancadas são leves e não geram afastamento persistente; acréscimos são sorteados no início; campo 2D é representação posicional, não física; não existe abandono automático por mínimo de atletas; saves somente entre rodadas. Não foi copiado código de referencias/footbras-legado.

Revisão final: corrigidos reinícios após gol/fora/defesa, assistência vinculada à criação e cartão vinculado à falta do infrator. As regressões específicas estão incluídas nos 101 testes; toda a bateria foi repetida após essas correções, sem reduzir faixas de aceitação.
