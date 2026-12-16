# Brasfoot Local — MVP 0.1

## Preparação desta cópia Git

O repositório público não inclui ZIP, base gerada com escudos, referências antigas ou builds. Antes de compilar/jogar, siga `docs/dados-locais.md` para provisionar os dados localmente. Os números de testes/resultados históricos referem-se à base 2027.15 documentada; não são garantia para uma base diferente. O README remoto original foi preservado.

## Arquitetura expansível — fluxo atual

A aplicação React carrega `public/dados/manifest.json` e seus pacotes JSON no startup, fora do bundle. O carregamento valida campos, IDs com namespace, elencos e vínculos; erro mostra explicação e permite tentar novamente. Gere os arquivos locais conforme [docs/dados-locais.md](docs/dados-locais.md); não publique dados/escudos automaticamente.

Novas carreiras usam `attributes-1`, arquitetura `calendar-1`, economia `calendar-ledger-1` e save v4. **Avançar Calendário** percorre dias reais, recupera energia e faz treino leve, simulando datas intermediárias da IA até o próximo jogo humano ou decisão. **Jogar partidas da data** abre o acompanhamento ao vivo: 1x/2x/4x/8x equivalem a 1000/500/250/125 ms por minuto. Pausa/passo/decisões e simulação rápida continuam disponíveis.

Mercado inclui extrato por data: bilheteria por jogo, folha mensal única por clube, premiação por torneio e transferências com janela. Reputação e capacidade são estado da carreira; fórmulas são provisórias. Pacotes podem configurar ligas e copas compartilhando clubes sem partidas na mesma data. Copas têm chaveamento, ida/volta e pênaltis separados do placar normal; suspensões são por competição. O pacote padrão continua uma liga, sem copa inventada. Até quatro treinadores são suportados no domínio; a interface continua solo, sem rede LAN. Acesso/rebaixamento efetivos e próxima temporada não estão implementados. Contratos e limites: [Calendário e competições](docs/calendario-competicoes.md).

Saves antigos v1/v2/v3 continuam legíveis sem renomear IDs, trocar o motor nem cobrar finanças retroativas. O HTML mínimo permanece clássico e usa a base local histórica separada. Veja [GAME_ARCHITECTURE.md](GAME_ARCHITECTURE.md) para contratos atuais. As seções seguintes preservam também registros históricos dos incrementos anteriores.

## Interface principal retrô (React)

Execute `npm run dev` e abra o endereço local do Vite. Esta é a interface principal: abas Clube, Elenco & Tática, Rodada, Campeonatos & Ligas e Mercado, tabelas ordenáveis e painéis retrô próprios. Jogar rodada abre o acompanhamento ao vivo e permite pausar, avançar minuto e finalizar; Simular rodada rapidamente é uma alternativa secundária. O mini-placar e o estado persistem ao consultar outras abas. No motor detalhado, a central reúne placar eletrônico, velocidades 1x/2x/4x/8x, campo interativo, troca rápida, estatísticas/fluxo e tabela projetada, com resumo pós-jogo. Consulte `docs/central-rodada-ao-vivo.md`.

Durante uma rodada ativa não é possível alterar escalação nem salvar/carregar/trocar carreira: finalize a rodada antes de exportar. Fechar/recarregar aceitando sair perde o progresso não exportado; não existe salvamento automático. Mercado permite consultar, filtrar, observar e comprar nas novas carreiras com gestão v3 já ativa; em saves antigos, Ativar gestão pede confirmação. A economia é simulada e provisória. Durante a rodada/pausa, consulta e observação continuam disponíveis; apenas concluir compras fica bloqueado até fechar a rodada. Consulte `docs/gestao-competicoes-mercado.md`. No clássico não há lesões/cartões/fadiga. Ao ativar o motor detalhado, energia, cartões, suspensões e substituições passam a ser simulados e exibidos de verdade; lesões persistentes continuam fora do escopo; o modelo events-1 registra apenas pancadas leves na partida.

Validação deste redesign: `npm run check` passou com 20 testes e build; smoke do HTML passou; os 6 testes reais de navegador passaram em desenvolvimento e produção, com repetição de produção após ajuste mobile. Permanecem avisos não bloqueantes de comentários do Zod e bundle de aproximadamente 705 kB. Arquitetura, decisões e limites: `docs/frontend-retro90s.md`. Inventário exato: `docs/arquivos-frontend-retro90s.md`.

## Motor de eventos por setores

Novas ativações do motor detalhado usam `events-1`: posse, progressão, criação e finalização encadeadas, quantidade de chances separada de conversão, parâmetros em `matchBalance.ts` e calibração por baterias de seeds fixas. A simulação rápida executa o mesmo loop do modo ao vivo. Saves detalhados anteriores sem a marca do modelo continuam no algoritmo anterior, sem migração silenciosa; mvp-1 permanece preservado. A telemetria acrescenta bloqueios/recuperações ofensivas e desfechos estruturados. Há pancadas leves com redução de energia, não lesões persistentes. Notas são originais, não oficiais.

Consulte `docs/motor-eventos-setores.md` para contratos, compatibilidade e transporte compacto sem perda dos eventos no save. A bateria final de 28 cenários/5.600 simulações está em [Relatório de calibração](docs/relatorio-calibracao-events-1.md), incluindo números, método e limites do balanço.

## Atributos individuais, energia e evolução

Nas novas carreiras React, os atributos já estão ativos. Em carreiras detalhadas antigas, **Ativar atributos individuais** pede confirmação e muda somente as próximas partidas para `attributes-1`. São18 atributos universais, overall derivado por posição, pressão/criação/finalização por atributos de quem executa, consumo físico por ações, recuperação e treino por rodada. Elenco oferece ficha completa, avaliações posicionais e seis focos de treino; savesv2/v3 conservam origem e modelos anteriores sem migração silenciosa. Geração e fórmulas são provisórias, não avaliações reais dos atletas. Não há nova temporada jogável.

Contratos, compatibilidade e limites: [Atributos, energia e evolução](docs/atributos-energia-evolucao.md). Experimento reproduzível: `node --import tsx scripts/experiment-attributes.ts`; rótulos de atletas são perfis sintéticos, não medições do futebol real.

## Gestão v3 — competições e mercado

Novas carreiras React já têm gestão. Em saves antigos, na aba Mercado, **Ativar gestão** pede confirmação e habilita observação e compras, com finanças provisórias identificadas como simulação. O save v3 preserva a origem e o histórico de cada transferência; v1/v2 continuam aceitos. Não há migração automática, vendas, empréstimos ou agentes livres inventados. Em Campeonatos & Ligas há classificação completa/forma, rodadas, líderes e ficha de clube. O seletor está preparado para competições carregadas; a base atual oferece somente uma Liga de teste. Faixas de classificação são ilustrativas, sem acesso/rebaixamento.

Documentação e fórmulas: `docs/gestao-competicoes-mercado.md`. Resultados de validação mais recentes e situação de publicação: `PROGRESSO.md`; as contagens nas seções anteriores são registros históricos.

## Alternativa mínima sem instalar

Abra `Jogar-Brasfoot.html` no Edge ou Chrome atualizado, diretamente pela pasta. Escolha um clube, inicie a carreira, ajuste os titulares e use Jogar rodada. Tabela e Jogos permitem consultar a competição. Use Salvar para baixar o JSON e Carregar para continuar. O progresso fica em memória: fechar ou recarregar sem exportar perde as mudanças. O aviso do navegador depende da política do navegador e de interação prévia.

O arquivo é autossuficiente, sem CDN, servidor externo, conta ou instalação. Esta entrega alternativa usa uma interface DOM simples sobre o mesmo domínio e save do projeto React. Conserva apenas as telas mínimas: não inclui o redesign retrô, Mercado ou acompanhamento ao vivo; novas telas ficam somente no React. A compatibilidade de export/import entre as duas interfaces foi testada no Edge real. Não confundir o HTML com um build React.

## Desenvolver localmente com React

Use Node.js 22 LTS ou superior compatível e abra o terminal na pasta do projeto. Execute `npm install`, depois `npm run check` e `npm run dev`. Abra o endereço localhost exibido pelo Vite. A instalação precisa de acesso ao registro npm; jogar depois não depende de conexão. O servidor usa somente loopback, não fica exposto à rede por padrão.

`npm run test` executa testes do domínio e do importador. `npm run import:data` regenera o recorte a partir do ZIP preservado e valida o contrato de save antes de escrever. `npm run build:standalone` atualiza o HTML autossuficiente. `npm run test:standalone` regenera o HTML e executa um smoke test com DOM simulado. `npm run build` verifica tipos e compila React/Vite; `npm run preview` serve esse build localmente.

## Conteúdo e limites

O MVP tem 20 clubes, 648 jogadores, escalação 4-3-3, três posturas, 38 rodadas, 380 partidas, gols, estatísticas, classificação e conclusão de uma temporada. A liga é um recorte dos 20 clubes brasileiros de maior `level` no pacote, não a composição oficial da Série A. O banco fornecido se identifica como Brasfoot Next 2027, versão 2027.15. A data dos dados não equivale a verificação de atualização no mundo real.

Força atual e atributos foram gerados para teste por regra determinística documentada, sem converter potencial em força atual. O motor inicial considera atributos, adequação posicional, setores, mando e postura; não contém ainda fase, entrosamento, moral, fadiga persistente, lesões, cartões, substituições ou acompanhamento interativo. O xG exibido é cálculo interno provisório, não modelo validado em futebol real.

Mercado possui agora um incremento de compras/observação opt-in, ainda sem contratos completos, vendas ou empréstimos. Patrocínios, TV/PPV, sócio-torcedor, naming rights, reputação viva completa e avanço para outra temporada permanecem no planejamento. O fim desta versão é o encerramento da primeira temporada, sem implementar acesso/rebaixamento. Não há salvamento automático no navegador nem acesso silencioso ao disco.

## Verificação desta entrega

Validação realizada em 14/12/2026 no Windows, com Node 26.15.0, npm 11.21.3 e Edge 159:

- `npm run check`: 12 testes de domínio/importação, tipagem e build React/Vite passaram.
- `npm run test:standalone`: HTML regenerado e 1 smoke test de temporada em DOM simulado passou.
- `npm run test:browser`: 4 testes Playwright no Edge real passaram contra desenvolvimento e produção. Incluem pesquisa sem acentos, escalação/autoescalação/tática, 38 rodadas, tabela/detalhes, download e upload JSON, recarga, continuação idêntica, rejeição de inválidos sem perder estado, confirmações, aviso de saída, teclado, largura de 375 px e compatibilidade React/HTML.
- `npm audit`: zero vulnerabilidades conhecidas após atualização de Zod e TOML. `package-lock.json` gerado e versões verificadas.

Os testes de navegador usam Edge instalado; para outro sistema, ajuste `channel` em `playwright.config.ts`. Com `npm run dev` ativo, execute `npm run test:browser` em outro terminal. Para testar produção, use `npm run build`, inicie `npm run preview` e defina `BRASFOOT_TEST_URL=http://127.0.0.1:4173` no ambiente do teste. O servidor não é iniciado automaticamente pela suíte.

Capturas desktop/mobile foram inspecionadas; não houve erro de console no fluxo completo. O build emite dois avisos de comentários/anotações internas do Zod removidas pelo Rollup, sem falha de compilação. O aviso de saída foi verificado por navegação cancelada; recarga após exportação foi verificada separadamente. Outros navegadores, celular físico e leitores de tela não foram testados. Consulte `docs/mvp-local.md`.

## Incremento do motor por minuto — 15/12/2026

O núcleo agora pode iniciar uma partida e avançá-la por minuto, com snapshot interno serializável e retomada do gerador aleatório. O modo rápido usa exatamente essas transições; os resultados anteriores foram preservados por regressão de 90 confrontos e saves. `npm run check` passou com 18 testes, tipagem e build; o HTML foi regenerado e seu smoke passou. Os 4 testes reais Edge foram repetidos e passaram em desenvolvimento e produção. Contrato e limites em `docs/motor-por-minuto.md`.

O incremento inicial não adicionava acompanhamento ao vivo; a reorganização retrô posterior passou a oferecê-lo no React. O save continua sendo exportado somente entre rodadas, sem partida em andamento. Não houve alteração de fórmulas, coeficientes ou formato dos saves existentes.

## Motor detalhado — API de domínio

A nova API `detailed-1` oferece táticas/estilos/formações, decisões e substituições ao vivo, acréscimos, IA, energia/cartões, estatísticas, série de momentum e notas originais. Está conectada ao React por **Ativar motor detalhado**, com confirmação explícita, mantendo o clássico e seus saves sem conversão automática. Há decisões, cinco trocas, campo 2D, estatísticas, fluxo, notas/MVP e artilharia. Guia e limites em `docs/interface-detalhada.md`; instalação em outro computador em `docs/segundo-computador.md`.

Para demonstrar uma rodada completa pela API pública, execute `node --import tsx scripts/demo-detailed.ts`. A migração é explícita (`migrateCareer`), com save próprio `encodeDetailedSave`/`decodeDetailedSave`. Detalhes, regras provisórias e limitações: `docs/motor-detalhado.md`.

## Continuar no Claude Code

Abra esta pasta e peça: “Leia CLAUDE.md e docs/mvp-local.md. Instale as dependências do novo MVP, execute npm run check e npm run test:standalone e valide a aplicação no navegador. Corrija bloqueadores desse marco antes de adicionar funcionalidades. Não execute scripts do legado nem use saves pessoais.”

## Créditos

Dados de Brasfoot Next: https://github.com/Brasfoot-Next/database, pacote 2027.15 fornecido pelo usuário. Dados sob CC BY-SA 4.0, com licença integral em `public/dados/LICENSE.txt` e incorporada ao HTML. O recorte e os atributos de teste são adaptações; não representam avaliação oficial dos atletas. Nomes, escudos, marcas e demais elementos pertencem a seus titulares. Verificar permissões antes de distribuição pública.
