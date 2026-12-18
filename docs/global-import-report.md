# Importação global — ETAPA A

Revisão de 18/12/2026, base db2de2c e árvore compartilhada preservada. Fonte Brasfoot Next 2027.15; SHA-256 do ZIP: `027ba273c7182579ea574845629a6a94c0e83f8f993178e84e7ce5accea9652b`. ZIP somente lido em memória com JSZip; sem extração, execução de scripts, download ou uso de saves pessoais.

Fonte real: 48 ligas nacionais e 1559 clubes em 132 países, 43632 jogadores nos elencos. README incluído está desatualizado (34 ligas/1236 clubes/34895 jogadores). Selecionados: **48 países, 1301 clubes, 36853 jogadores e 74 divisões**. Bytes variam apenas com o timestamp; valor desta revisão normalizada: 22246894 bytes de pacotes (manifesto/licença separados).

## Contrato e seleção

- CLI: `node scripts/import-data.cjs --global --from-local CAMINHO.zip`; opcional `--only bra` ou lista por vírgula. Não baixa a fonte. `--from-local dataset.json` clássico e os exports csv/slug/toDataPackage/writeDataPackage foram preservados; novos exports buildGlobalPackages/writeGlobalPackages/GLOBAL_LIMITS.
- Saída schemaVersion 2 por país em public/dados, manifesto version 1 com country/region/clubCount/playerCount/competitionCount/sizeBytes/divisions. Arquivos JSON gerados permanecem ignorados; nenhuma publicação. LICENSE.txt existente é preservado, divergência aborta. A escrita valida todos os pacotes, conjunto e manifesto antes de gravar, mas não oferece rollback transacional se o disco falhar durante escrita.
- Clubes válidos ordenados por sourceLevel decrescente e ID; distribuídos nas capacidades declaradas pelos TOMLs, sem inventar composição oficial. Só países com leagues/<país>.toml são elegíveis. Cada divisão usa ao menos dois clubes; excedentes não recebem liga fictícia.
- Formato de teste: apenas liga simples; two_rounds preserva turno ou turno/returno. Grupos, mata-mata, repetições, classificações agregadas e playoffs originais NÃO são reproduzidos. As divisões afetadas são marcadas adaptadas no selection e nas tabelas abaixo. Nenhuma copa, estadual, competição continental ou seleção é criada nesta etapa.
- Pirâmide country+pyramidId; vizinhas de tier consecutivo têm vagas de acesso/rebaixamento conciliadas. Topo não sobe e fundo não cai para divisão inexistente. Usa relegated_directly (ou relegated se ausente); promotion_places=0 é interpretado como não especificado, seguindo as vagas diretas do vizinho. Divergências usam mínimo compatível e limites de faixas sem sobreposição. Isso é adaptação explícita para teste, não regulamento oficial/playoffs.
- Calendário de teste em 14 de janeiro; intervalo calculado entre 1 e 7 dias para caber em 330 dias conforme clubes/turnos. Divisões de 36/40 clubes usam intervalo 4 dias; não são datas oficiais.
- Elenco exige 11–100 atletas, ao menos um goleiro e dez jogadores de linha, país/posição/lado/potencial válidos. Idades normalizadas a 16–45 e nomes ausentes recebem identificação provisória com aviso. Força e cinco atributos são estimativas determinísticas para teste, não avaliações reais.
- star/world_class são opcionais e, quando presentes, booleanos literais true/false da fonte. Coluna ausente não inventa flag; valores como 1 são rejeitados. Não importa youth.csv, técnicos, cores, uniformes nem troféus.
- ZIP limitado a 128 MiB/30000 entradas/256 MiB descompactados; TOML 64 KiB, CSV 2 MiB. Caminhos absolutos/traversal/backslash, links simbólicos e raiz ambígua são rejeitados. PNG opcional: 112000 bytes, assinatura/IHDR e dimensões 1–2048; inválidos usam fallback. Não é decodificador PNG completo.
- src/data/brazil-mvp.json e saves antigos não são regravados/migrados. Pacotes alheios já listados no manifesto são preservados. Sem ETAPA B, fullcheck, commit, push ou operação de branch executados pelo agente importador.

## Países e divisões efetivamente gerados

| País | Região | Clubes fonte/válidos/selecionados | Jogadores | Tiers:clubes | Bytes | Avisos |
|---|---|---:|---:|---|---:|---:|
| ALG | CAF | 16/16/16 | 447 | 1:16 | 273103 | 1 |
| ARG | CONMEBOL | 66/66/66 | 1831 | 1:30, 2:36 | 1084431 | 26 |
| AUS | AFC | 13/13/12 | 328 | 1:12 | 172174 | 14 |
| AUT | UEFA | 13/13/12 | 333 | 1:12 | 158585 | 0 |
| BEL | UEFA | 19/19/18 | 523 | 1:18 | 314511 | 0 |
| BOL | CONMEBOL | 16/16/16 | 420 | 1:16 | 256104 | 0 |
| BRA | CONMEBOL | 64/64/64 | 1883 | 1:20, 2:20, 3:24 | 1146577 | 151 |
| BUL | UEFA | 16/16/14 | 364 | 1:14 | 225374 | 0 |
| CHI | CONMEBOL | 32/32/32 | 1039 | 1:16, 2:16 | 594558 | 35 |
| CHN | AFC | 18/18/16 | 498 | 1:16 | 301187 | 0 |
| COL | CONMEBOL | 22/22/20 | 603 | 1:20 | 333061 | 0 |
| CRO | UEFA | 16/16/10 | 272 | 1:10 | 177819 | 0 |
| CZE | UEFA | 16/16/16 | 467 | 1:16 | 295695 | 0 |
| DEN | UEFA | 14/14/12 | 323 | 1:12 | 197446 | 0 |
| ECU | CONMEBOL | 16/16/16 | 392 | 1:16 | 240232 | 0 |
| EGY | CAF | 20/20/20 | 590 | 1:20 | 366905 | 1 |
| ENG | UEFA | 94/94/92 | 2684 | 1:20, 2:24, 3:24, 4:24 | 1609982 | 4 |
| ESP | UEFA | 82/82/82 | 2018 | 1:20, 2:22, 3:40 | 1362417 | 2 |
| FRA | UEFA | 54/54/54 | 1407 | 1:18, 2:18, 3:18 | 863147 | 3 |
| GER | UEFA | 60/60/56 | 1584 | 1:18, 2:18, 3:20 | 948519 | 2 |
| GRE | UEFA | 15/14/14 | 423 | 1:14 | 245387 | 0 |
| IND | AFC | 17/17/14 | 391 | 1:14 | 217862 | 1 |
| IRL | UEFA | 10/10/10 | 255 | 1:10 | 147556 | 0 |
| ITA | UEFA | 44/44/40 | 1143 | 1:20, 2:20 | 641838 | 9 |
| JPN | AFC | 40/40/40 | 1382 | 1:20, 2:20 | 719633 | 1 |
| KOR | AFC | 29/29/29 | 992 | 1:12, 2:17 | 549899 | 2 |
| KSA | AFC | 21/21/18 | 591 | 1:18 | 329137 | 0 |
| MAR | CAF | 16/16/16 | 439 | 1:16 | 283998 | 30 |
| MEX | CONCACAF | 34/34/34 | 904 | 1:18, 2:16 | 620997 | 6 |
| NED | UEFA | 38/38/38 | 1052 | 1:18, 2:20 | 662368 | 49 |
| NOR | UEFA | 19/19/16 | 407 | 1:16 | 211997 | 0 |
| PAR | CONMEBOL | 20/20/20 | 575 | 1:12, 2:8 | 332006 | 1 |
| PER | CONMEBOL | 35/35/35 | 901 | 1:18, 2:17 | 598953 | 95 |
| POL | UEFA | 21/21/18 | 537 | 1:18 | 285670 | 6 |
| POR | UEFA | 33/33/33 | 960 | 1:18, 2:15 | 605384 | 1 |
| QAT | AFC | 12/12/12 | 348 | 1:12 | 191856 | 0 |
| ROU | UEFA | 39/39/38 | 1055 | 1:16, 2:22 | 689337 | 11 |
| RUS | UEFA | 16/16/16 | 450 | 1:16 | 269680 | 0 |
| SCO | UEFA | 22/22/22 | 575 | 1:12, 2:10 | 369520 | 1 |
| SRB | UEFA | 16/16/14 | 440 | 1:14 | 260498 | 0 |
| SUI | UEFA | 22/22/22 | 628 | 1:12, 2:10 | 364974 | 1 |
| SWE | UEFA | 19/19/16 | 427 | 1:16 | 264224 | 0 |
| TUR | UEFA | 38/38/38 | 1113 | 1:18, 2:20 | 681104 | 4 |
| UAE | AFC | 14/14/14 | 470 | 1:14 | 289661 | 0 |
| UKR | UEFA | 16/16/16 | 435 | 1:16 | 263528 | 5 |
| URU | CONMEBOL | 22/21/16 | 423 | 1:16 | 248977 | 0 |
| USA | CONCACAF | 30/30/30 | 754 | 1:30 | 498070 | 0 |
| VEN | CONMEBOL | 28/28/28 | 777 | 1:14, 2:14 | 480953 | 1 |

## Formatos originais e adaptações

R=round_count, G=groups, KO=knockout_teams; A=promotion_places; Q=relegated/relegated_directly. Campos originais completos de cada divisão seguem conservados no relatório em memória retornado por buildGlobalPackages; recursos não representados pelo schema do jogo são omitidos, não executados.

| País/tier | Vagas fonte→seleção | two_rounds | R/G/KO | A | Q | Formato adaptado |
|---|---:|---|---|---:|---|---|
| ALG/1 | 16→16 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| ARG/1 | 30→30 | true | 0/2/8 | 0 | 2/2 | sim; liga simples de teste |
| ARG/2 | 36→36 | true | 0/2/4 | 0 | 0/0 | sim; liga simples de teste |
| AUS/1 | 12→12 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| AUT/1 | 12→12 | true | 2/0/0 | 0 | 0/0 | sim; liga simples de teste |
| BEL/1 | 18→18 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| BOL/1 | 16→16 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| BRA/1 | 20→20 | true | 0/0/0 | 0 | 4/4 | liga simples; alocação não oficial |
| BRA/2 | 20→20 | true | 0/0/0 | 0 | 4/4 | liga simples; alocação não oficial |
| BRA/3 | 24→24 | false | 0/0/0 | 0 | 4/4 | liga simples; alocação não oficial |
| BUL/1 | 14→14 | true | 4/0/0 | 0 | 2/2 | sim; liga simples de teste |
| CHI/1 | 16→16 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| CHI/2 | 16→16 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| CHN/1 | 16→16 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| COL/1 | 20→20 | true | 0/0/8 | 0 | 0/0 | sim; liga simples de teste |
| CRO/1 | 10→10 | true | 3/0/0 | 0 | 1/1 | sim; liga simples de teste |
| CZE/1 | 16→16 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| DEN/1 | 12→12 | true | 2/0/4 | 0 | 0/0 | sim; liga simples de teste |
| ECU/1 | 16→16 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| EGY/1 | 20→20 | true | 0/0/0 | 0 | 3/3 | liga simples; alocação não oficial |
| ENG/1 | 20→20 | true | 0/0/0 | 0 | 3/3 | liga simples; alocação não oficial |
| ENG/2 | 24→24 | true | 0/0/0 | 2 | 3/3 | liga simples; alocação não oficial |
| ENG/3 | 24→24 | true | 0/0/0 | 2 | 3/3 | liga simples; alocação não oficial |
| ENG/4 | 24→24 | true | 0/0/0 | 2 | 3/3 | liga simples; alocação não oficial |
| ESP/1 | 20→20 | true | 0/0/0 | 0 | 3/3 | liga simples; alocação não oficial |
| ESP/2 | 22→22 | true | 0/0/0 | 1 | 4/4 | liga simples; alocação não oficial |
| ESP/3 | 40→40 | true | 0/2/4 | 1 | 0/0 | sim; liga simples de teste |
| FRA/1 | 18→18 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| FRA/2 | 18→18 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| FRA/3 | 18→18 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| GER/1 | 18→18 | true | 0/0/0 | 0 | 3/2 | liga simples; alocação não oficial |
| GER/2 | 18→18 | true | 0/0/0 | 0 | 3/2 | liga simples; alocação não oficial |
| GER/3 | 20→20 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| GRE/1 | 14→14 | true | 2/0/0 | 0 | 4/1 | sim; liga simples de teste |
| IND/1 | 14→14 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| IRL/1 | 10→10 | true | 4/0/0 | 0 | 0/0 | sim; liga simples de teste |
| ITA/1 | 20→20 | true | 0/0/0 | 0 | 3/3 | liga simples; alocação não oficial |
| ITA/2 | 20→20 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| JPN/1 | 20→20 | true | 0/0/0 | 0 | 3/3 | liga simples; alocação não oficial |
| JPN/2 | 20→20 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| KOR/1 | 12→12 | true | 0/0/0 | 0 | 1/1 | liga simples; alocação não oficial |
| KOR/2 | 17→17 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| KSA/1 | 18→18 | true | 0/0/0 | 0 | 3/3 | liga simples; alocação não oficial |
| MAR/1 | 16→16 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| MEX/1 | 18→18 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| MEX/2 | 16→16 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| NED/1 | 18→18 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| NED/2 | 20→20 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| NOR/1 | 16→16 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| PAR/1 | 12→12 | true | 2/0/0 | 0 | 2/2 | sim; liga simples de teste |
| PAR/2 | 8→8 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| PER/1 | 18→18 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| PER/2 | 17→17 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| POL/1 | 18→18 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| POR/1 | 18→18 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| POR/2 | 15→15 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| QAT/1 | 12→12 | true | 0/0/0 | 0 | 1/1 | liga simples; alocação não oficial |
| ROU/1 | 16→16 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| ROU/2 | 22→22 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| RUS/1 | 16→16 | true | 0/0/0 | 0 | 4/2 | liga simples; alocação não oficial |
| SCO/1 | 12→12 | true | 3/0/0 | 0 | 1/1 | sim; liga simples de teste |
| SCO/2 | 10→10 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| SRB/1 | 14→14 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| SUI/1 | 12→12 | true | 3/0/0 | 0 | 1/1 | sim; liga simples de teste |
| SUI/2 | 10→10 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| SWE/1 | 16→16 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| TUR/1 | 18→18 | true | 0/0/0 | 0 | 3/3 | liga simples; alocação não oficial |
| TUR/2 | 20→20 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| UAE/1 | 14→14 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |
| UKR/1 | 16→16 | true | 0/0/0 | 0 | 3/2 | liga simples; alocação não oficial |
| URU/1 | 16→16 | true | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| USA/1 | 30→30 | false | 0/0/0 | 0 | 0/0 | liga simples; alocação não oficial |
| VEN/1 | 14→14 | true | 2/0/4 | 0 | 2/2 | sim; liga simples de teste |
| VEN/2 | 14→14 | true | 0/0/0 | 0 | 2/2 | liga simples; alocação não oficial |

## Omissões e avisos

- ALG: 0 idades normalizadas, 1 escudos ausentes/inválidos.
- ARG: 0 idades normalizadas, 1 escudos ausentes/inválidos.
- clubs/arg/chaco-for-ever/squad.csv:2: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:3: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:4: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:5: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:6: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:7: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:8: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:9: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:10: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:11: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:12: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:13: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:14: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:15: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:16: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:17: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:18: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:19: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:20: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:21: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:22: nome ausente, identificação provisória
- clubs/arg/chaco-for-ever/squad.csv:23: nome ausente, identificação provisória
- clubs/arg/deportivo-maipu/squad.csv:2: nome ausente, identificação provisória
- clubs/arg/deportivo-maipu/squad.csv:20: nome ausente, identificação provisória
- ARG divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- AUS: excedentes sem vaga (1): aus:western-united.
- clubs/aus/western-united/squad.csv:10: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:11: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:12: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:13: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:14: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:15: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:16: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:17: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:18: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:19: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:20: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:21: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:22: nome ausente, identificação provisória
- clubs/aus/western-united/squad.csv:23: nome ausente, identificação provisória
- AUT: excedentes sem vaga (1): aut:blau-weiss-linz.
- BEL: excedentes sem vaga (1): bel:fcv-dender-eh.
- clubs/bra/anapolis/squad.csv:2: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:3: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:4: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:5: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:6: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:7: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:8: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:9: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:10: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:11: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:12: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:13: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:14: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:15: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:16: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:17: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:18: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:19: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:20: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:21: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:22: nome ausente, identificação provisória
- clubs/bra/anapolis/squad.csv:23: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:7: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:8: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:11: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:12: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:16: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:17: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:18: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:19: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:21: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:22: nome ausente, identificação provisória
- clubs/bra/figueirense/squad.csv:23: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:2: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:3: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:4: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:5: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:6: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:7: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:8: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:9: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:10: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:11: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:12: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:13: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:14: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:15: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:16: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:17: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:18: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:19: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:20: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:21: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:22: nome ausente, identificação provisória
- clubs/bra/floresta/squad.csv:23: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:2: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:3: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:4: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:5: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:6: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:7: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:8: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:9: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:10: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:11: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:12: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:13: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:14: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:15: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:16: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:17: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:18: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:19: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:20: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:21: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:22: nome ausente, identificação provisória
- clubs/bra/gama/squad.csv:23: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:2: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:3: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:4: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:5: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:6: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:7: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:8: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:9: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:10: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:11: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:12: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:13: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:14: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:15: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:16: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:17: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:18: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:19: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:20: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:21: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:22: nome ausente, identificação provisória
- clubs/bra/goiatuba/squad.csv:23: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:2: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:3: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:4: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:5: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:6: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:7: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:8: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:9: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:10: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:11: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:12: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:13: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:14: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:15: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:16: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:17: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:18: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:19: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:20: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:21: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:22: nome ausente, identificação provisória
- clubs/bra/nacional/squad.csv:23: nome ausente, identificação provisória
- clubs/bra/paysandu/squad.csv:18: nome ausente, identificação provisória
- clubs/bra/paysandu/squad.csv:19: nome ausente, identificação provisória
- clubs/bra/paysandu/squad.csv:20: nome ausente, identificação provisória
- clubs/bra/paysandu/squad.csv:21: nome ausente, identificação provisória
- clubs/bra/paysandu/squad.csv:22: nome ausente, identificação provisória
- clubs/bra/paysandu/squad.csv:23: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:2: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:3: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:4: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:5: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:6: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:7: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:8: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:9: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:10: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:11: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:12: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:13: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:14: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:15: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:16: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:17: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:18: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:19: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:20: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:21: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:22: nome ausente, identificação provisória
- clubs/bra/uberlandia/squad.csv:23: nome ausente, identificação provisória
- BRA divisões 1/2: acesso/rebaixamento conciliado em 4 vagas, sem playoffs.
- BRA divisões 2/3: acesso/rebaixamento conciliado em 4 vagas, sem playoffs.
- BUL: excedentes sem vaga (2): bul:fratria, bul:hebar.
- clubs/chi/deportes-copiapo/squad.csv:19: nome ausente, identificação provisória
- clubs/chi/deportes-recoleta/squad.csv:11: nome ausente, identificação provisória
- clubs/chi/deportes-recoleta/squad.csv:12: nome ausente, identificação provisória
- clubs/chi/deportes-recoleta/squad.csv:21: nome ausente, identificação provisória
- clubs/chi/deportes-recoleta/squad.csv:22: nome ausente, identificação provisória
- clubs/chi/deportes-santa-cruz/squad.csv:16: nome ausente, identificação provisória
- clubs/chi/deportes-santa-cruz/squad.csv:17: nome ausente, identificação provisória
- clubs/chi/deportes-santa-cruz/squad.csv:18: nome ausente, identificação provisória
- clubs/chi/deportes-santa-cruz/squad.csv:19: nome ausente, identificação provisória
- clubs/chi/deportes-santa-cruz/squad.csv:20: nome ausente, identificação provisória
- clubs/chi/deportes-santa-cruz/squad.csv:21: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:2: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:3: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:4: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:5: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:6: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:7: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:8: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:9: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:10: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:11: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:12: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:13: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:14: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:15: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:16: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:17: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:18: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:19: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:20: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:21: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:22: nome ausente, identificação provisória
- clubs/chi/o-higgins/squad.csv:23: nome ausente, identificação provisória
- clubs/chi/palestino/squad.csv:2: nome ausente, identificação provisória
- CHI divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- CHN: excedentes sem vaga (2): chn:changchun-yatai, chn:meizhou-hakka.
- COL: excedentes sem vaga (2): col:envigado-fc, col:union-magdalena.
- CRO: excedentes sem vaga (6): cro:nk-dubrava-tim-kabel, cro:hnk-vukovar-1991, cro:nk-bsk-bijelo-brdo, cro:nk-dugopolje, cro:nk-hrvace, cro:nk-sesvete.
- DEN: excedentes sem vaga (2): den:fredericia, den:vejle-boldklub.
- EGY: 0 idades normalizadas, 1 escudos ausentes/inválidos.
- ENG: excedentes sem vaga (2): eng:barrow, eng:harrogate-town.
- ENG: 1 idades normalizadas, 0 escudos ausentes/inválidos.
- ENG divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- ENG divisões 2/3: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- ENG divisões 3/4: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- ESP divisões 1/2: acesso/rebaixamento conciliado em 1 vagas, sem playoffs.
- ESP divisões 2/3: acesso/rebaixamento conciliado em 1 vagas, sem playoffs.
- FRA: 0 idades normalizadas, 1 escudos ausentes/inválidos.
- FRA divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- FRA divisões 2/3: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- GER: excedentes sem vaga (4): ger:1-fc-schweinfurt-05, ger:fc-erzgebirge-aue, ger:ssv-ulm-1846, ger:tsv-1860-munchen.
- GER divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- GER divisões 2/3: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- clubs/gre/ofi-crete/club.toml: clubs/gre/ofi-crete/squad.csv:13: identidade inválida.
- IND: excedentes sem vaga (3): ind:jamshedpur-fc, ind:mohammedan-sc, ind:united-tigers-sc.
- IND: 0 idades normalizadas, 1 escudos ausentes/inválidos.
- ITA: excedentes sem vaga (4): ita:pescara, ita:reggiana, ita:spezia, ita:ssc-bari.
- clubs/ita/spezia/squad.csv:16: nome ausente, identificação provisória
- clubs/ita/spezia/squad.csv:17: nome ausente, identificação provisória
- clubs/ita/spezia/squad.csv:18: nome ausente, identificação provisória
- clubs/ita/spezia/squad.csv:19: nome ausente, identificação provisória
- clubs/ita/spezia/squad.csv:20: nome ausente, identificação provisória
- clubs/ita/spezia/squad.csv:21: nome ausente, identificação provisória
- clubs/ita/spezia/squad.csv:22: nome ausente, identificação provisória
- clubs/ita/spezia/squad.csv:23: nome ausente, identificação provisória
- ITA divisões 1/2: acesso/rebaixamento conciliado em 3 vagas, sem playoffs.
- JPN divisões 1/2: acesso/rebaixamento conciliado em 3 vagas, sem playoffs.
- KOR: 0 idades normalizadas, 1 escudos ausentes/inválidos.
- KOR divisões 1/2: acesso/rebaixamento conciliado em 1 vagas, sem playoffs.
- KSA: excedentes sem vaga (3): ksa:al-akhdoud-saudi-club, ksa:al-najma-sc, ksa:damac-fc.
- clubs/mar/us-amal-tiznit/squad.csv:2: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:3: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:4: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:5: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:6: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:7: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:8: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:9: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:10: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:11: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:12: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:13: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:14: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:15: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:16: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:17: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:18: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:19: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:20: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:21: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:22: nome ausente, identificação provisória
- clubs/mar/us-amal-tiznit/squad.csv:23: nome ausente, identificação provisória
- clubs/mar/widad-temara/squad.csv:16: nome ausente, identificação provisória
- clubs/mar/widad-temara/squad.csv:17: nome ausente, identificação provisória
- clubs/mar/widad-temara/squad.csv:18: nome ausente, identificação provisória
- clubs/mar/widad-temara/squad.csv:19: nome ausente, identificação provisória
- clubs/mar/widad-temara/squad.csv:20: nome ausente, identificação provisória
- clubs/mar/widad-temara/squad.csv:21: nome ausente, identificação provisória
- clubs/mar/widad-temara/squad.csv:22: nome ausente, identificação provisória
- clubs/mar/widad-temara/squad.csv:23: nome ausente, identificação provisória
- clubs/mex/necaxa/squad.csv:18: nome ausente, identificação provisória
- clubs/mex/necaxa/squad.csv:19: nome ausente, identificação provisória
- clubs/mex/necaxa/squad.csv:20: nome ausente, identificação provisória
- clubs/mex/necaxa/squad.csv:21: nome ausente, identificação provisória
- clubs/mex/necaxa/squad.csv:22: nome ausente, identificação provisória
- clubs/mex/necaxa/squad.csv:23: nome ausente, identificação provisória
- clubs/ned/ado-den-haag/squad.csv:7: nome ausente, identificação provisória
- clubs/ned/ado-den-haag/squad.csv:12: nome ausente, identificação provisória
- clubs/ned/ado-den-haag/squad.csv:13: nome ausente, identificação provisória
- clubs/ned/ado-den-haag/squad.csv:21: nome ausente, identificação provisória
- clubs/ned/cambuur/squad.csv:11: nome ausente, identificação provisória
- clubs/ned/cambuur/squad.csv:17: nome ausente, identificação provisória
- clubs/ned/cambuur/squad.csv:18: nome ausente, identificação provisória
- clubs/ned/cambuur/squad.csv:20: nome ausente, identificação provisória
- clubs/ned/cambuur/squad.csv:26: nome ausente, identificação provisória
- clubs/ned/excelsior/squad.csv:4: nome ausente, identificação provisória
- clubs/ned/excelsior/squad.csv:9: nome ausente, identificação provisória
- clubs/ned/excelsior/squad.csv:14: nome ausente, identificação provisória
- clubs/ned/excelsior/squad.csv:22: nome ausente, identificação provisória
- clubs/ned/excelsior/squad.csv:24: nome ausente, identificação provisória
- clubs/ned/excelsior/squad.csv:25: nome ausente, identificação provisória
- clubs/ned/fc-groningen/squad.csv:3: nome ausente, identificação provisória
- clubs/ned/fc-groningen/squad.csv:5: nome ausente, identificação provisória
- clubs/ned/fc-groningen/squad.csv:26: nome ausente, identificação provisória
- clubs/ned/fc-twente/squad.csv:17: nome ausente, identificação provisória
- clubs/ned/fc-utrecht/squad.csv:4: nome ausente, identificação provisória
- clubs/ned/fc-utrecht/squad.csv:5: nome ausente, identificação provisória
- clubs/ned/feyenoord/squad.csv:4: nome ausente, identificação provisória
- clubs/ned/fortuna-sittard/squad.csv:16: nome ausente, identificação provisória
- clubs/ned/fortuna-sittard/squad.csv:19: nome ausente, identificação provisória
- clubs/ned/go-ahead-eagles/squad.csv:8: nome ausente, identificação provisória
- clubs/ned/go-ahead-eagles/squad.csv:9: nome ausente, identificação provisória
- clubs/ned/go-ahead-eagles/squad.csv:22: nome ausente, identificação provisória
- clubs/ned/go-ahead-eagles/squad.csv:30: nome ausente, identificação provisória
- clubs/ned/nec-nijmegen/squad.csv:22: nome ausente, identificação provisória
- clubs/ned/nec-nijmegen/squad.csv:24: nome ausente, identificação provisória
- clubs/ned/nec-nijmegen/squad.csv:27: nome ausente, identificação provisória
- clubs/ned/nec-nijmegen/squad.csv:29: nome ausente, identificação provisória
- clubs/ned/pec-zwolle/squad.csv:4: nome ausente, identificação provisória
- clubs/ned/pec-zwolle/squad.csv:8: nome ausente, identificação provisória
- clubs/ned/pec-zwolle/squad.csv:13: nome ausente, identificação provisória
- clubs/ned/pec-zwolle/squad.csv:19: nome ausente, identificação provisória
- clubs/ned/sc-heerenveen/squad.csv:10: nome ausente, identificação provisória
- clubs/ned/sc-heerenveen/squad.csv:21: nome ausente, identificação provisória
- clubs/ned/sparta-rotterdam/squad.csv:4: nome ausente, identificação provisória
- clubs/ned/sparta-rotterdam/squad.csv:7: nome ausente, identificação provisória
- clubs/ned/sparta-rotterdam/squad.csv:8: nome ausente, identificação provisória
- clubs/ned/telstar/squad.csv:21: nome ausente, identificação provisória
- clubs/ned/willem-ii/squad.csv:8: nome ausente, identificação provisória
- clubs/ned/willem-ii/squad.csv:10: nome ausente, identificação provisória
- clubs/ned/willem-ii/squad.csv:12: nome ausente, identificação provisória
- clubs/ned/willem-ii/squad.csv:19: nome ausente, identificação provisória
- clubs/ned/willem-ii/squad.csv:20: nome ausente, identificação provisória
- clubs/ned/willem-ii/squad.csv:23: nome ausente, identificação provisória
- NED divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- NOR: excedentes sem vaga (3): nor:bryne-fk, nor:fk-haugesund, nor:stromsgodset-if.
- PAR divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- clubs/per/academia-cantolao/squad.csv:19: nome ausente, identificação provisória
- clubs/per/academia-cantolao/squad.csv:20: nome ausente, identificação provisória
- clubs/per/academia-cantolao/squad.csv:21: nome ausente, identificação provisória
- clubs/per/academia-cantolao/squad.csv:22: nome ausente, identificação provisória
- clubs/per/academia-cantolao/squad.csv:23: nome ausente, identificação provisória
- clubs/per/academia-cantolao/squad.csv:24: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:2: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:3: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:4: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:5: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:6: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:7: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:8: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:9: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:10: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:11: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:12: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:13: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:14: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:15: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:16: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:17: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:18: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:19: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:20: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:21: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:22: nome ausente, identificação provisória
- clubs/per/ada-agropecuaria/squad.csv:23: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:2: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:3: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:4: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:5: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:6: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:7: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:8: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:9: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:10: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:11: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:12: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:13: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:14: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:15: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:16: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:17: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:18: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:19: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:20: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:21: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:22: nome ausente, identificação provisória
- clubs/per/estudiantil-cni/squad.csv:23: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:2: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:3: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:4: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:5: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:6: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:7: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:8: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:9: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:10: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:11: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:12: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:13: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:14: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:15: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:16: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:17: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:18: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:19: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:20: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:21: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:22: nome ausente, identificação provisória
- clubs/per/san-marcos-de-huari/squad.csv:23: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:2: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:3: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:4: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:5: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:6: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:7: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:8: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:9: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:10: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:11: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:12: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:13: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:14: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:15: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:16: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:17: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:18: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:19: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:20: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:21: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:22: nome ausente, identificação provisória
- clubs/per/union-minas/squad.csv:23: nome ausente, identificação provisória
- PER divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- POL: excedentes sem vaga (3): pol:bruk-bet-termalica-nieciecza, pol:lechia-gdansk, pol:arka-gdynia.
- clubs/pol/lechia-gdansk/squad.csv:19: nome ausente, identificação provisória
- clubs/pol/lechia-gdansk/squad.csv:20: nome ausente, identificação provisória
- clubs/pol/lechia-gdansk/squad.csv:21: nome ausente, identificação provisória
- clubs/pol/lechia-gdansk/squad.csv:22: nome ausente, identificação provisória
- clubs/pol/lechia-gdansk/squad.csv:23: nome ausente, identificação provisória
- clubs/pol/lechia-gdansk/squad.csv:24: nome ausente, identificação provisória
- POR divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- ROU: excedentes sem vaga (1): rou:fc-hermannstadt.
- clubs/rou/fc-hermannstadt/squad.csv:14: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:15: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:16: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:17: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:18: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:19: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:20: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:21: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:22: nome ausente, identificação provisória
- clubs/rou/fc-hermannstadt/squad.csv:23: nome ausente, identificação provisória
- ROU divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.
- SCO divisões 1/2: acesso/rebaixamento conciliado em 1 vagas, sem playoffs.
- SRB: excedentes sem vaga (2): srb:fk-napredak-krusevac, srb:fk-tsc-backa-topola.
- SUI divisões 1/2: acesso/rebaixamento conciliado em 1 vagas, sem playoffs.
- SWE: excedentes sem vaga (3): swe:ifk-norrkoping, swe:ifk-varnamo, swe:osters-if.
- TUR: 0 idades normalizadas, 3 escudos ausentes/inválidos.
- TUR divisões 1/2: acesso/rebaixamento conciliado em 3 vagas, sem playoffs.
- clubs/ukr/chornomorets-odesa/squad.csv:3: nome ausente, identificação provisória
- clubs/ukr/chornomorets-odesa/squad.csv:8: nome ausente, identificação provisória
- clubs/ukr/chornomorets-odesa/squad.csv:17: nome ausente, identificação provisória
- clubs/ukr/chornomorets-odesa/squad.csv:21: nome ausente, identificação provisória
- clubs/ukr/chornomorets-odesa/squad.csv:29: nome ausente, identificação provisória
- clubs/uru/miramar-misiones/club.toml: Elenco insuficiente: uru:miramar-misiones.
- URU: excedentes sem vaga (5): uru:ca-fenix, uru:ca-rentistas, uru:central-espanol-fc, uru:club-deportivo-maldonado, uru:paysandu-fc.
- VEN divisões 1/2: acesso/rebaixamento conciliado em 2 vagas, sem playoffs.

## Verificações efetivamente executadas

- `BRASFOOT_SOURCE_ZIP=CAMINHO_REAL node --import tsx --test tests/importer.test.ts tests/global-importer.test.ts`: 11/11 aprovados, zero falhas, zero ignorados (2,69 s). Os três testes clássicos permaneceram verdes; oito testes globais cobrem múltiplos países, IDs/ordenação, flags reais/opcionais, seletores, elencos inválidos, traversal/symlink, PNG/limites, calendário 40 clubes, bytes/writer e ZIP real.
- Construção em memória dos 48 pacotes reais seguida de validação de cada pacote, manifesto e conjunto completo. Saídas locais autorizadas gravadas por writeGlobalPackages após prontidão do schema.
- Verificações fullcheck/browser do responsável não são resultados deste agente; consultar o fechamento da tarefa principal. Nenhuma execução de legado.
