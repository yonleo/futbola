# Requisitos e propostas discutidos

## Finalidade e autoridade

Este arquivo registra o conteúdo relevante das conversas de planejamento para permitir continuidade no Claude Code. É uma síntese, não uma transcrição literal. Requisitos expressos pelo responsável pelo projeto são separados de sugestões técnicas do assistente. Nada aqui autoriza iniciar toda a implementação de uma vez. O escopo geral permanece em [escopo.md](escopo.md), e a análise do jogo anterior está em [avaliacao-legado.md](avaliacao-legado.md).

## Requisitos expressos pelo responsável pelo projeto

### Identidade e processo de desenvolvimento

O objetivo é um jogo de gerenciamento de futebol no estilo Brasfoot, com fluidez e profundidade construídas incrementalmente. Antes de programar, o responsável quer organizar escopo, arquitetura e decisões. O banco Brasfoot Next fornecido será a fonte de dados pretendida. Após a avaliação do FootBras Manager, o responsável autorizou descartar da implementação qualquer componente cujo reaproveitamento traga mais custo, risco ou limitações que benefício. Não preservar código por já existir: reconstruir quando for melhor para o projeto. Essa autorização não solicita apagar os arquivos de referência nem iniciar toda a implementação. As decisões devem ficar na pasta do projeto para consulta pelo Claude Code; não depender de memória compartilhada entre conversas.

### Patrocínios e mídia

Incluir patrocínio master, demais espaços comerciais da camisa (incluindo manga), contrato com fornecedor de material esportivo, contratos de TV/transmissão, cota da liga, pay-per-view, sócio-torcedor e naming rights do estádio. Os demais espaços da camisa ainda precisam de definição, sem presumir quantidade ilimitada. No contexto do jogo, esses itens serão modelados como modalidades comerciais e de receita distintas; não confundir automaticamente direitos de transmissão da competição com direitos de imagem individuais dos atletas.

O responsável pediu pelo menos três opções com perfis diferentes em cada modalidade. Interpretação operacional registrada: opções para a pessoa que joga gerenciando o clube, não patrocínios pessoais de cada atleta. A interface de escolha/renovação deve apresentar alternativas comparáveis e economicamente distintas, não somente três marcas com valores diferentes. Regras de elegibilidade, exclusividade e vigência devem ser respeitadas. Para cota coletiva da liga, a parcela imposta pela competição não é negociável individualmente: propor pelo menos três alternativas compatíveis no âmbito de direitos efetivamente disponíveis ao clube, ou levar a escolha coletiva à decisão da liga se esse sistema for aprovado. Não inventar três cotas independentes a receber simultaneamente.

Sócio-torcedor não é um patrocinador: as três opções serão propostas de planos/estratégias de adesão, com diferenças de preço, benefícios, adesão e custo. Fornecedor esportivo e naming rights também precisam de perfis próprios, não mera cópia do contrato master. Esses detalhes de implementação e os três perfis concretos por modalidade ainda serão refinados com o responsável.

O jogador deve poder escolher entre propostas com garantia maior e propostas com garantia menor e potencial maior de ganho condicionado a desempenho, incluindo bônus por vitória. O risco é não atingir a receita variável; não foi pedido um sistema de multas ou perda do valor fixo. Fórmulas, valores, patrocinadores, duração e calendário dos contratos ainda não foram aprovados.

### Valores e metas comerciais proporcionais ao clube

O responsável explicitou que clubes de escalões muito diferentes não devem receber propostas de valores semelhantes. Barcelona e Capivariano foram citados como exemplo de contraste de porte desejado na simulação, não como fonte de valores reais de contratos. As pelo menos três alternativas de cada modalidade são relativas ao contexto de cada clube, e não uma tabela monetária universal aplicada a todos.

Metas contratuais também precisam refletir capacidade e contexto: não atribuir automaticamente a um clube pequeno as mesmas exigências esportivas ou comerciais de uma potência. Os objetivos devem considerar competições disputadas e perspectiva atual. Condições, valores-base e critérios exatos ainda serão calibrados.

Esse requisito deve respeitar a reputação viva: avaliar o porte atual na carreira, e não eternizar a diferença pelos nomes dos clubes. Se um clube pequeno se consolidar como potência, suas novas ofertas e metas devem acompanhar o crescimento; decadência sustentada também pode afetar novas propostas. Contratos já assinados mantêm suas condições, exceto cláusulas explícitas previamente acordadas.

Como proposta técnica, estimar capacidade comercial por reputação atual, torcida/engajamento, exposição, mercado da competição, trajetória e ativo negociado; caixa alto isoladamente não equivale a audiência alta. Usar projeções de elenco/resultados para calibrar metas e respeitar regras coletivas de mídia: uma parcela igualitária da liga pode legitimamente ser igual entre participantes, sem tornar iguais os pacotes comerciais totais. Esses mecanismos são propostas; o requisito confirmado é diferenciação coerente de valores e metas pelo porte atual.

### Reputação viva e continuidade dos clubes

O clube deve mudar organicamente conforme a carreira. O exemplo de referência é levar um clube da quarta divisão à primeira, conquistar títulos, fortalecer a economia e melhorar o elenco. Ao sair, o clube não pode ser redefinido como pequeno por causa de sua classificação inicial.

O patrimônio construído deve continuar existindo: jogadores, caixa, contratos e as demais dimensões que forem implementadas. A diretoria deve elevar expectativas conforme a capacidade e o histórico atuais, e a torcida pode crescer. A IA deve administrar o clube a partir desse estado, procurando manter competitividade e repor jogadores vendidos quando houver necessidade e capacidade. Isso não significa garantir permanência eterna no topo: um declínio deve ter causas na simulação, não uma regra de regressão à categoria original.

A economia do clube não deve ser reiniciada com a saída do treinador. Ela continua sujeita a receitas, despesas e decisões do mundo simulado. Eventos econômicos aleatórios foram mencionados como possibilidade, mas não têm regras aprovadas.

O exemplo da quarta divisão orienta a arquitetura da carreira de longo prazo; não significa que quatro divisões já estejam aprovadas para a primeira versão jogável.

### Motor de partidas — direção aprovada

O responsável aprovou a direção proposta para o motor híbrido, com eventos ao longo do tempo, forças setoriais, probabilidades dinâmicas e separação entre criação de oportunidades, qualidade da chance e conversão. Não simular necessariamente cada passe nem coordenadas de campo. Táticas devem ter benefícios e custos, e a IA deve reagir a tempo, placar, fadiga e banco. Aprovar a direção não define coeficientes nem torna válido o motor do legado.

O responsável explicitou atributos dos jogadores, mando (casa ou visitante), fase do time, entrosamento e aleatoriedade, junto aos fatores previamente discutidos: formação, adequação posicional, instruções e confrontos táticos, fadiga/condição física, moral, jogadores efetivamente em campo, expulsões/vantagem numérica, lesões, substituições e contexto de placar e tempo. Pesos devem ser distintos; efeitos secundários podem ser muito pequenos. Escalas, curvas, limites e coeficientes continuam pendentes de calibração.

## Detalhamento técnico e propostas ainda em aberto

### Motor aprovado: parâmetros e implementação a validar

Reputação não deve conceder bônus oculto direto de gol: suas consequências esportivas ocorrem principalmente pela capacidade de formar elenco, estrutura e contexto. Evitar penalidades duplicadas de fadiga ou vantagens contadas várias vezes. Detalhes como moral e pressão precisarão de efeito explícito e limitado.

Ao vivo e rápido devem chamar a mesma transição do motor, mudando apenas apresentação e comandos. Cada partida deve ter gerador aleatório próprio, com semente e estado serializáveis. A narração não deve consumir a aleatoriedade usada para o resultado. O objetivo é reproduzir resultados e eventos com mesmas entradas e mesma sequência de comandos, inclusive após save/load, para uma mesma versão do motor.

Calibrar distribuição de placares, chances, gols e efeito das intervenções. As médias citadas no planejamento original são hipóteses, não dados reais verificados nesta análise nem metas universais. Testar também propriedades: força superior gera vantagem agregada, não vitória certa; expulsões prejudicam em média sem predeterminar uma partida; nenhum plano tático domina todos os cenários.

Atributos relevantes e adequação à função formam a base de cada ação, não apenas uma média geral do elenco. Força tática/setorial e número de jogadores disponíveis alteram oportunidades concretas. Mando é um efeito contextual moderado a calibrar, sem aplicar simultaneamente bônus integral ao mandante e penalidade espelhada ao visitante. Campo neutro precisa neutralizar esse componente. A fase é um sinal recente ajustado ao nível dos adversários e à expectativa, com decaimento; não deve recompensar vitórias duas vezes por meio da moral. Entrosamento deriva da familiaridade entre jogadores, funções e plano; não deve virar bônus permanente independente de quem está em campo. Mudança tática e integração de reforços podem afetá-lo gradualmente, com intensidade a validar.

Aleatoriedade é sorteio dos eventos condicionados pelas probabilidades, não uma porcentagem arbitrária somada à força nem uma decisão prévia de quem ganha. Efeitos secundários devem ser limitados e evitar ciclos de vitória → fase → bônus → vitória sem contrapartida. Fadiga, moral e entrosamento devem ter mecanismos próprios; não multiplicar penalidades pelo mesmo efeito repetido. Tempo e placar modificam decisões táticas; lesão altera disponibilidade/condição; expulsão altera quantidade e distribuição de jogadores. Esses fatores não precisam ser todos multiplicadores globais do time.

A calibração deve variar um fator por vez em lotes de sementes, medir efeitos por tipo de evento e testar interações. Fazer testes específicos para campo neutro, sequência de resultados com adversários fracos/fortes, troca de titulares, lesão/expulsão, e retomada de partida. Não prometer pesos universais em porcentagens que somem 100%, pois os fatores atuam em etapas diferentes do motor.

### Modelo comercial

Separar contrato de patrocínio de contrato/regra de distribuição de mídia. Um contrato comercial pode conter identificador, clube, patrocinador, espaço, vigência, parcelas fixas, bônus por evento ou meta, condições e registro de liquidações. Master e manga são espaços diferentes, com exclusividade temporal por espaço. Termos assinados não devem ser recalculados silenciosamente ao mudar a reputação ou atualizar o jogo.

Para master e outros espaços da camisa, propor os perfis conservador (garantia maior e variável menor), equilibrado (fixo e bônus intermediários) e desempenho (garantia menor e potencial maior), sem uma alternativa dominar as outras em todos os cenários. Esses nomes e parâmetros são sugestão, não três fórmulas já aprovadas. Fornecedor esportivo pode oferecer remuneração fixa, participação em vendas ou modelo misto; custos, fornecimento e royalties precisam de regras explícitas. TV/PPV pode comparar piso garantido, mistura de piso e participação, e maior exposição à audiência, somente onde direitos estejam disponíveis e sem redistribuir o mesmo direito várias vezes. Naming rights pode contrapor prazo/fixo maior, contrato mais flexível e componente variável de exposição. Sócio-torcedor pode comparar plano acessível de volume, equilíbrio e plano premium de benefícios, com custo dos benefícios e eventual ocupação de assentos conciliados à bilheteria. Nenhuma alternativa garante receita superior sem hipótese de adesão ou desempenho.

Distinguir receita garantida, receita projetada, obrigação vencida e dinheiro recebido. Projeções dependem de desempenho e não são saldo disponível. Para exemplificar risco, foi apresentado em conversa um cenário inteiramente fictício de 38 jogos: 12 milhões garantidos contra 8 milhões mais 250 mil por vitória, com igualdade em 16 vitórias. Esses números serviram apenas para explicar o conceito e não são parâmetros aprovados nem valores comerciais reais.

A regra de mídia pode dividir um fundo da liga entre parcela igualitária, desempenho e audiência, desde que os percentuais somem o total e PPV não seja pago novamente se já estiver incluído. A competição deve determinar as regras. Torcida engajada e exposição podem influenciar PPV sem simular assinantes individualmente. Valores, percentuais e contratos não estão definidos.

Liquidações devem ser idempotentes: o mesmo resultado de partida não pode pagar o mesmo bônus duas vezes. Cada evento precisa de identidade estável, com competição e partida, e deve ser conciliado com obrigações e lançamentos. A regra precisa dizer quais competições contam, se prorrogação ou disputa de pênaltis caracteriza vitória e como tratar partidas adiadas, anuladas ou corrigidas. Assinatura no meio da temporada exige definição explícita de proporcionalidade.

### Modelo de reputação viva

Separar prestígio esportivo de longo prazo, desempenho recente, torcida consolidada, engajamento atual, saúde financeira, estrutura institucional e ambição da diretoria. Prestígio e torcida consolidada mudam mais lentamente; forma e interesse atual reagem mais rápido. Caixa, dívidas, contratos e estrutura são estados concretos, não apenas efeitos de uma nota de reputação.

O perfil inicial pode inicializar a carreira, mas não funcionar como teto permanente ou destino obrigatório. Contratações, salários, patrocínios e metas da diretoria devem consultar capacidade atual. Clubes da IA e do usuário precisam de estados comparáveis; assumir ou deixar um clube não deve regenerar patrimônio, receitas ou categoria. A reputação deve ser salva e continuar atualizando fora do clube controlado.

Evitar crescimento infinito: salários, manutenção, capacidade, concorrência e riscos de gestão funcionam como contrapartidas. Eventos aleatórios, se aprovados, devem ter probabilidades e impactos limitados, com causas visíveis, sem resets disfarçados.

## Sequência proposta para implementação futura

Começar pelos contratos de dados e uma temporada mínima. Introduzir save/load básico cedo, para não perder progresso e testar continuidade; aperfeiçoar recuperação e migrações mais tarde. Projetar desde o início identidade e estado persistente de todos os clubes, mesmo antes de implementar toda a reputação.

Depois da base, extrair e testar regras úteis do legado. Comercial pode começar com master e manga, parcela fixa e bônus por vitória. TV coletiva e PPV entram como incremento separado. Reputação e decisões da IA devem ser validadas em múltiplas temporadas, incluindo troca do treinador. Não desenvolver motor avançado, economia e olheiros simultaneamente.

## Critérios propostos para aceite futuro

Uma partida acompanhada e a mesma partida executada rapidamente devem gerar eventos e estado final equivalentes com mesma semente e mesmos comandos. Salvar e retomar deve manter essa continuidade, sem depender de quantas vezes a tela foi redesenhada.

Pagar um evento repetido deve manter o caixa inalterado; parcelas e bônus devem conciliar com o contrato. Trocar a ordem dos contratos não deve alterar a receita total de fechamento. Mudar regra econômica em versão futura não pode reescrever termos assinados sem política explícita.

Sair de um clube deve preservar imediatamente elenco, patrimônio, contratos e dimensões persistentes. Carreiras posteriores devem mostrar gestão e reposição coerentes, sem retorno forçado ao patamar inicial. Avaliar várias sementes e trajetórias; um único resultado ruim não prova reset, e um único clube bem-sucedido não prova equilíbrio.

## Decisões ainda pendentes

O responsável aprovou iniciar o MVP no navegador local com TypeScript e React, interface simples sem sombras nem textos desnecessários e save inicial por export/import JSON. A execução React/Vite e o marco de uma temporada com export/import foram validados no Edge real em desenvolvimento e produção em 14/12/2026; ver [mvp-local.md](mvp-local.md) para resultados e limites. Desktop/Electron não é obrigação aprovada. Quantidade final de ligas/divisões, regras completas do motor, escala definitiva de atributos, fórmulas econômicas e política futura de compatibilidade seguem em aberto. O recorte inicial de teste não define esses sistemas finais.
