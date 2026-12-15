# Progresso do projeto

## Colaboração — 15/12/2026

Destino confirmado pelo responsável: https://github.com/yonleo/futbola, público. Remoto já continha README.md na main (commit inicial 6345478). Foi clonado em pasta separada Documents/futbola, preservando a pasta Brasfoot original e o README remoto sem alterações. Branch inicial: setup/importacao-projeto; origin aponta para o destino confirmado. Git/GitHub CLI e autenticação funcionam, com permissão WRITE. Primeira publicação concluída: commit 9da377d dos 67 arquivos aprovado pelo responsável e enviado para origin/setup/importacao-projeto. Hash local e remoto conferidos iguais após o push, com árvore limpa. Upstream configurado como origin/setup/importacao-projeto. Main e README remoto preservados; nenhum merge realizado. Não fazer merge automático em main.

Recorte aprovado: fonte própria, testes, documentação, licença/atribuição e configuração portátil. Não publicar referências/ZIP/legado, dataset gerado com escudos, relatório gerado, dependências, dist, resultados/capturas, HTML gerado, configurações pessoais ou saves. `.gitignore` reforçado nesta cópia. README remoto original preservado. Dataset copiado somente para caminho ignorado local para validar; ZIP permanece fora do clone. Busca inicial por padrões de tokens/chaves/atribuições de credenciais não encontrou ocorrências nos candidatos, sem garantir auditoria exaustiva.

`docs/dados-locais.md` explica provisionamento obrigatório antes de build/testes, sem download automático. Teste específico do ZIP aceita BRASFOOT_SOURCE_ZIP; sem a fonte externa, somente esse teste é explicitamente ignorado. Demais testes/build exigem dataset local compatível 2027.15. Nenhuma pessoa deve interpretar clone sem dados como instalação pronta para jogar.

## Estado funcional

React/TypeScript/Vite é a UI principal, com frontend retrô. O responsável autorizou integrar detailed-1 à UI e publicar a branch ao concluir. Carreiras começam clássicas; Ativar motor detalhado pede confirmação explícita, preserva origem/histórico e passa a usar save v2. Há cinco mentalidades, sete estilos, cinco formações, cinco substituições, decisões durante pausa/ao vivo, campo 2D com energia/notas, estatísticas, fluxo, MVP e artilharia. HTML mínimo permanece somente mvp-1/save v1. Saves manuais entre rodadas, sem partida parcial nem salvamento automático. Ver docs/interface-detalhada.md.

Resultados anteriores documentados: 44 testes unitários, build, smoke HTML e seis testes reais da UI. Validação efetivamente executada no clone: npm ci concluiu (auditoria zero vulnerabilidades conhecidas); npm run check passou com 44 testes, zero ignorados, tipagem e build; npm run test:standalone passou com 1 smoke. O teste de fonte real usou BRASFOOT_SOURCE_ZIP apontando para o ZIP preservado fora do clone. Navegador real não foi reexecutado nesta tarefa de colaboração. Permanecem avisos não bloqueantes de comentários do Zod, tamanho do bundle e scripts de instalação do esbuild não aprovados no npm, sem impedir build/testes.

## Próximo passo

Importação publicada na branch de trabalho; revisão e incorporação à main devem ocorrer por pull request, sem merge automático. Nas próximas tarefas usar este clone como cópia principal, verificar status/upstream, sincronizar com fast-forward quando seguro e atualizar o progresso antes do commit/push. Após configurar upstream, seguir CLAUDE.md no início/fim das próximas tarefas.

A integração está na branch feat/motor-detalhado-interface, criada após fetch/pull --ff-only da setup sincronizada. A publicação inclui apenas fontes, testes e documentação; não incorpora dados locais, ZIP, builds, saves nem configurações pessoais. Não trabalhar alternadamente nas duas pastas: Documents/futbola é a cópia principal.

## Integração React detalhada — 15/12/2026

O controlador distingue carreira/sessão v1 de v2, exportando pelo codec correto; careerView é apenas projeção de leitura para consultas comuns. Lineup v2 é independente de origin; campos opcionais preservam compatibilidade de saves v2 anteriores. A UI agenda três dias de descanso (24 pontos/teto100) uma vez entre rodadas via marcador persistido, não por clique repetível. Suspensos precisam sair da escalação (Autoescalar disponível). Regras e valores provisórios documentados.

O fluxo usa somente pontos reais da simulação, azul positivo/mandante e laranja negativo/visitante, textura, seletor por teclado e tabela; paleta validada (aviso de contraste laranja coberto por rótulos/tabela). Campo estático por formação, não animação física. Notas e MVP são cálculo próprio, não avaliações oficiais. Resultados concluídos guardam estatísticas/eventos/notas, não snapshot completo de ações. Componentes próprios sem copiar código/CSS do legado.

Validação completa final com BRASFOOT_SOURCE_ZIP correto: npm run check passou com 55 testes, zero falhas/ignorados, tipagem e build. Validações anteriores nesta tarefa: primeira suíte com 54 aprovados/1 ignorado por ZIP ausente; importador repetido com caminho externo correto e 3/3 aprovados. Build/tipagem passaram após corrigir tipos HTMLOptionElement no teste de navegador. Smoke standalone: 1/1. Edge real: 8/8 em desenvolvimento e 8/8 em produção, incluindo regressões clássicas, migração cancelada/confirmada, táticas, cinco trocas, pausa entre abas, save v2/arquivo inválido, igualdade rápido/ao vivo, notas/fluxo/artilharia, teclado e 375 px. A primeira execução teve 7/8 por seletor de status ambíguo (output também tem papel status); corrigido no teste antes das execuções verdes. Capturas desktop/mobile inspecionadas; campo ajustado para evitar sobreposição de etiquetas. npm audit: zero vulnerabilidades conhecidas. Avisos não bloqueantes: comentários Zod e bundle principal ~757 kB. Celular físico, outros navegadores e leitores de tela não testados.

Guia docs/segundo-computador.md preparado para Messi: ferramentas, pasta nova/acesso, conta própria/convite GitHub, branch correta, dados externos, testes e rotina de colaboração. Apelido não autentica conta nem concede permissões. Main ainda só tem README; o código inicial e esta integração deverão ser revisados antes de merge, nunca automático.
