# Escopo inicial — jogo de gerenciamento de futebol

## 1. Visão do produto
Criar um jogo de gerenciamento de futebol leve, rápido e acessível, inspirado na experiência clássica do Brasfoot. O jogador assume um clube, escala a equipe, define táticas, acompanha partidas e conduz o time por temporadas. A profundidade será adicionada gradualmente, priorizando primeiro um ciclo de temporada completo e funcional.

A base de dados fornecida é um ZIP do repositório Brasfoot Next (`github.com/Brasfoot-Next/database`). A inspeção do arquivo confirmou dados em TOML, CSV e PNG, organizados por clubes, ligas nacionais, estaduais, seleções e troféus. O arquivo também inclui `manifest.toml`, README e licença. A estrutura e os exemplos de campos estão resumidos em `docs/fonte-de-dados.md`; o importador ainda deve ser implementado contra os arquivos reais e validado em lote.

## Registro complementar e situação atual

Os requisitos discutidos sobre motor, patrocínios, direitos de transmissão e reputação viva estão em [requisitos-discutidos.md](requisitos-discutidos.md), separados das sugestões ainda não aprovadas. A revisão estática do backup anterior está em [avaliacao-legado.md](avaliacao-legado.md). O responsável autorizou reconstruir do zero qualquer componente cujo reaproveitamento traga mais custo, risco ou limitações que benefício. Reutilização é opcional, condicionada a benefício demonstrável, sem obrigação de portar a arquitetura antiga. Preservar os arquivos de referência não obriga a incorporá-los ao jogo. Não começar implementação integral a partir da simples presença de código legado.

## 2. Princípios de produto e engenharia
- Separar regras do jogo e simulação da interface.
- Construir de forma incremental, mantendo uma versão jogável em cada etapa.
- Usar os mesmos princípios matemáticos para jogos do usuário e jogos simulados da IA.
- Validar dados importados e explicar erros sem travar a aplicação.
- Preservar os dados de origem; os saves contêm o estado próprio da carreira.
- Medir equilíbrio por simulações e testes, não apenas por impressão.
- Tratar valores-alvo de realismo como hipóteses de calibração, não como garantias universais.

## 3. Ciclo central de jogo
1. Iniciar uma carreira e escolher competição e clube.
2. Revisar elenco, escalação e tática.
3. Jogar ou avançar para a próxima rodada.
4. Simular as partidas da rodada.
5. Atualizar resultados, tabela, condição dos jogadores e finanças.
6. Consultar relatórios e preparar a equipe para a rodada seguinte.
7. Concluir a temporada e avançar para a próxima.

O primeiro marco jogável deve permitir completar uma temporada, mesmo que a simulação de partida e a interface sejam inicialmente simples.

## 4. Módulos do sistema

### 4.1 Importação e validação de dados
Ler os formatos efetivamente encontrados na fonte de dados (previstos: TOML, CSV e PNG), mapear registros externos para o modelo interno, validar campos obrigatórios e produzir um relatório de erros e avisos. Nunca presumir nomes de campos ou estrutura sem inspecionar os arquivos reais.

### 4.2 Domínio e contratos de dados
Definir modelos e invariantes para jogador, clube, liga/competição, temporada, partida, contrato e carreira. Cada entidade deve ter identificador estável. A separação entre dados estáticos importados e estado mutável da carreira deve ser clara.

### 4.3 Elenco e tática
Permitir escalação de titulares e reservas, escolha de formação, funções relevantes e postura tática. Validar posições, disponibilidade, suspensões e número de substituições segundo as regras configuradas.

### 4.4 Calendário e competição
Gerar calendário, registrar resultados e calcular classificação usando regras explícitas de pontuação e desempate. Começar com uma competição de pontos corridos, salvo decisão diferente.

### 4.5 Motor de partidas
Direção híbrida aprovada: eventos ao longo do tempo, criação de oportunidades, qualidade da chance e conversão. Considerar atributos dos jogadores, adequação posicional, forças setoriais e táticas, mando/visita, fase recente, entrosamento, fadiga/condição, moral, vantagem numérica, lesões, substituições e contexto de placar/tempo. Aleatoriedade atua sobre as probabilidades desses eventos. Pesos distintos e efeitos secundários pequenos são requisito; coeficientes e limites ainda serão calibrados, evitando contagem dupla. A simulação deve suportar modo interativo e rápido/silencioso com o mesmo motor. Usar gerador por partida com semente e estado serializáveis para reprodução.

### 4.6 Estado da carreira
Coordenar as transições entre partidas, rodadas e temporadas, atualizando todas as entidades de maneira consistente. As mudanças devem ser testáveis sem depender da interface.

### 4.7 Condição e disciplina
Gerenciar fadiga, recuperação, lesões e suspensões. Adicionar apenas quando a temporada básica estiver estável.

### 4.8 Finanças, comercial e mídia
Registrar caixa, salários, receitas e despesas, com regras transparentes e testes de equilíbrio em múltiplas temporadas. Incluir master, demais espaços da camisa (incluindo manga), fornecedor de material esportivo, TV/transmissão, cota da liga, PPV, sócio-torcedor e naming rights do estádio. Oferecer pelo menos três alternativas de perfis diferentes em cada modalidade de escolha pelo gestor; sócio-torcedor usa planos/estratégias, não contrato de patrocinador. Respeitar direitos coletivos da liga e direitos disponíveis, sem prometer três cotas individuais negociáveis onde isso não existe na regra. Contratos comerciais incluem garantia e variável, com bônus por vitória conforme a proposta. Separar projeção de saldo recebido, evitar duplicidade de receitas e preservar termos assinados. Fórmulas e regras detalhadas seguem pendentes; consultar [requisitos-discutidos.md](requisitos-discutidos.md).

### 4.8.1 Reputação viva e continuidade
O porte inicial do clube não pode ser destino obrigatório. Preservar patrimônio, elenco e contratos na saída do treinador. A gestão da IA e as metas da diretoria devem considerar capacidade atual e trajetória. O crescimento de torcida e a mudança de patamar fazem parte do requisito; separar prestígio, forma, torcida, economia e estrutura é proposta de implementação a validar. Prever estado persistente desde a fundação, com implementação gradual.

### 4.9 Mercado e olheiros
Incluir propostas, transferências e empréstimos entre clubes; depois, adicionar perfis de contratação da IA e scouting com informação incompleta e relatórios que perdem precisão ao longo do tempo.

### 4.10 Persistência
Salvar e carregar o estado completo da carreira, identificar versão do formato e validar dados ao carregar. O formato definitivo (JSON, SQLite ou outro) ainda depende da stack escolhida e dos requisitos do jogo.

### 4.11 Interface
Organizar telas de visão geral, escalação, calendário, partida, tabela, elenco, finanças e mercado. Favorecer navegação curta, tabelas ordenáveis, filtros e painel lateral de detalhes. A interface não deve duplicar regras do domínio.

## 5. Modelo inicial de entidades

### Jogador
Identificador interno, identificador de origem quando aplicável, nome, idade, posição, atributos, clube atual, contrato, condição física, moral e estado disciplinar. Separar atributos reais dos valores estimados que o sistema de scouting exibe.

### Clube
Identificador interno, nome, competição, elenco, reputação, orçamento, receitas/despesas relevantes e perfil de contratação da IA quando esse sistema existir.

### Competição
Identificador, temporada, clubes participantes, regras de pontuação, critérios de desempate e calendário.

### Partida
Identificador, competição e rodada, mandante, visitante, escalações, táticas, estado, eventos e resultado.

### Carreira
Versão do formato do save, treinador, temporada, clube controlado, competição ativa, estado mutável dos clubes e jogadores, calendário e histórico necessário para continuar a simulação.

Os campos exatos devem ser ajustados após inspeção da fonte de dados e escolha da stack. Este modelo é um ponto de partida, não um esquema fechado.

## 6. Etapas propostas

### Fase 0 — Alinhamento e reconhecimento
Escolher plataforma e stack; inspecionar o repositório de dados; decidir o escopo inicial de competições; definir contratos de dados e abordagem de save. Entrega: decisões registradas e estrutura técnica inicial.

### Fase 1 — Importador funcional
Importar uma amostra representativa de ligas, clubes, jogadores e escudos; validar registros e gerar relatório. Critério: dados carregam sem corrupção silenciosa e erros ficam identificáveis.

### Fase 2 — Temporada mínima jogável
Escolha de clube, escalação básica, calendário, simulação inicial, tabela, save/load básico e conclusão de temporada. Critério: uma temporada completa pode ser jogada do início ao fim, com recuperação do progresso. Robustez avançada de save fica para etapa posterior.

### Fase 3 — Motor de partidas avançado
Implementar gradualmente o modelo híbrido, eventos minuto a minuto, táticas, substituições e disciplina. Criar testes e simulações em massa. Critério: métricas e comportamento passam por revisão e são reproduzíveis.

Primeiro incremento aprovado e implementado em 15/12/2026: extração do motor existente em passos por minuto com snapshot interno de RNG, mantendo resultados e saves mvp-1. Não implementa interface ao vivo, novos fatores esportivos ou save de partida em andamento. Contrato e testes em [motor-por-minuto.md](motor-por-minuto.md); este incremento não encerra a Fase 3.

Incremento detailed-1 autorizado em 15/12/2026: domínio puro com táticas/estilos, formações, substituições/IA, energia, cartões, acréscimos, estatísticas e momentum, notas individuais e fechamento de rodada. Implementação versionada paralela e migração explícita preservam mvp-1. Interface ainda não migrou para esse motor. Coeficientes, recuperação e disciplina são hipóteses documentadas, não regulamento/calibração final. Ver [motor-detalhado.md](motor-detalhado.md).

Incremento autorizado em16/12/2026:18 atributos individuais universais, overall ponderado por função, influência em ações táticas, energia e evolução por treino/minutos/idade. Modelo `attributes-1` opt-in preserva `events-1`/legacy/mvp-1 e origem; evolução integrada no fechamento de rodada, API agregada de desenvolvimento de temporada sem criar novo calendário jogável. Fórmulas, limites e validação em [atributos-energia-evolucao.md](atributos-energia-evolucao.md). Dados gerados são simulação, não avaliações oficiais.

### Fase 4 — Carreira e condição
Adicionar fadiga, recuperação, lesões, suspensões, moral e transição de temporada. Introduzir evolução persistente de porte/reputação e expectativas, sem redefinir clubes após troca de treinador. Critério: várias temporadas sem estados inconsistentes e continuidade do patrimônio ao deixar um clube.

### Fase 5 — Finanças
Adicionar salários, receitas, despesas e orçamento. Desenvolver comercial em incrementos separados: primeiro master/manga com fixo e bônus por vitória; depois demais espaços da camisa, fornecedor esportivo, mídia/cota da liga/PPV, sócio-torcedor e naming rights, cada um em incremento próprio e com pelo menos três perfis de alternativas. Critério: contratos e pagamentos conciliam, eventos repetidos não duplicam receita e economia permanece compreensível em simulações prolongadas. Esta sequência é proposta técnica, não cronograma aprovado.

### Fase 6 — Mercado e olheiros
Adicionar negociações, movimentação de IA e relatórios de scouting. Critério: transações respeitam regras e clubes conseguem manter elencos funcionais.

### Fase 7 — Persistência, UX e entrega
Completar save/load, melhorar navegação e acessibilidade, medir desempenho e testar carreiras longas. Critério: saves são recuperáveis, a experiência é fluida e não há falhas críticas conhecidas.

## 7. Testes e calibração
- Testes unitários para calendário, classificação, desempates, elegibilidade de escalação e finanças.
- Testes de integração para importação, avanço de rodada e save/load.
- Testes determinísticos do motor com sementes fixas.
- Simulações em massa para medir gols, empates, vitórias de mandante e impacto relativo de força/tática/fadiga.
- Testes de longa duração com várias temporadas para detectar desequilíbrio econômico, elencos inválidos e problemas de desempenho.

As metas preliminares sugeridas no material inicial (média aproximada de 2,4–2,7 gols, cerca de 25% de empates e cerca de 45% de vitórias do mandante) precisam ser avaliadas contra a competição e o estilo desejados antes de virar critério rígido.

## 8. Decisões do primeiro marco e pendências

Aprovado iniciar localmente no navegador com TypeScript/React e interface simples sem sombras ou textos desnecessários. O marco implementa temporada de teste, escalação básica, resultados, tabela e export/import JSON. A seleção de 20 clubes por nível da fonte é recorte técnico explicitado, não composição oficial da Série A. Situação de validação e instruções estão em [mvp-local.md](mvp-local.md): instalação, lockfile, 12 testes de domínio/importação, build React, smoke HTML e 4 testes reais no Edge passaram em 14/12/2026, tanto em desenvolvimento como em produção. Uma alternativa HTML sem instalação compartilha o domínio e teve compatibilidade de save verificada. Novos módulos continuam sujeitos à aprovação.

Em 15/12/2026 foi autorizado frontend retrô original e modular em React, com bordas bevel sutis sem sombras, navegação persistente, rodada acompanhada e mini-placar. React é a UI principal; HTML autossuficiente preservado como alternativa mínima sem novas telas. Mercado nesta etapa é apenas consulta de jogadores. Save segue entre rodadas. Ver [frontend-retro90s.md](frontend-retro90s.md).

Empacotamento desktop, persistência definitiva, competições adicionais, regras finais do motor, calibração e implementação dos sistemas econômicos continuam em aberto. Licenças, atribuição e permissões de escudos devem ser revisadas antes de distribuição pública. O recorte MVP não aprova automaticamente esses detalhes futuros.

## 9. Regras de colaboração com o assistente de código
- Trabalhar um módulo pequeno por vez, com critérios de aceite claros.
- Inspecionar arquivos e código existentes antes de propor alterações.
- Não implementar funcionalidades futuras antes dos pré-requisitos estarem testados.
- Explicar premissas e manter decisões atualizadas neste documento.
- Ao terminar uma fase, executar testes relevantes e resumir resultados e limitações.
