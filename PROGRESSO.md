# Progresso do projeto

## Colaboração — 15/12/2026

Destino confirmado pelo responsável: https://github.com/yonleo/futbola, público. Remoto já continha README.md na main (commit inicial 6345478). Foi clonado em pasta separada Documents/futbola, preservando a pasta Brasfoot original e o README remoto sem alterações. Branch local: setup/importacao-projeto, sem upstream próprio ainda; origin aponta para o destino confirmado. Git/GitHub CLI e autenticação funcionam, com permissão WRITE. Primeira publicação concluída: commit 9da377d dos 67 arquivos aprovado pelo responsável e enviado para origin/setup/importacao-projeto. Hash local e remoto conferidos iguais após o push, com árvore limpa. Upstream configurado como origin/setup/importacao-projeto. Main e README remoto preservados; nenhum merge realizado. Não fazer merge automático em main.

Recorte aprovado: fonte própria, testes, documentação, licença/atribuição e configuração portátil. Não publicar referências/ZIP/legado, dataset gerado com escudos, relatório gerado, dependências, dist, resultados/capturas, HTML gerado, configurações pessoais ou saves. `.gitignore` reforçado nesta cópia. README remoto original preservado. Dataset copiado somente para caminho ignorado local para validar; ZIP permanece fora do clone. Busca inicial por padrões de tokens/chaves/atribuições de credenciais não encontrou ocorrências nos candidatos, sem garantir auditoria exaustiva.

`docs/dados-locais.md` explica provisionamento obrigatório antes de build/testes, sem download automático. Teste específico do ZIP aceita BRASFOOT_SOURCE_ZIP; sem a fonte externa, somente esse teste é explicitamente ignorado. Demais testes/build exigem dataset local compatível 2027.15. Nenhuma pessoa deve interpretar clone sem dados como instalação pronta para jogar.

## Estado funcional

React/TypeScript/Vite é a UI principal, com frontend retrô e rodada mvp-1; HTML autossuficiente é alternativa mínima. Saves manuais entre rodadas. API detailed-1 existe no domínio com migração explícita, táticas, substituições, energia/cartões, estatísticas, momentum e notas. Ainda não integrada à UI; consulte docs/motor-detalhado.md.

Resultados anteriores documentados: 44 testes unitários, build, smoke HTML e seis testes reais da UI. Validação efetivamente executada no clone: npm ci concluiu (auditoria zero vulnerabilidades conhecidas); npm run check passou com 44 testes, zero ignorados, tipagem e build; npm run test:standalone passou com 1 smoke. O teste de fonte real usou BRASFOOT_SOURCE_ZIP apontando para o ZIP preservado fora do clone. Navegador real não foi reexecutado nesta tarefa de colaboração. Permanecem avisos não bloqueantes de comentários do Zod, tamanho do bundle e scripts de instalação do esbuild não aprovados no npm, sem impedir build/testes.

## Próximo passo

Importação publicada na branch de trabalho; revisão e incorporação à main devem ocorrer por pull request, sem merge automático. Nas próximas tarefas usar este clone como cópia principal, verificar status/upstream, sincronizar com fast-forward quando seguro e atualizar o progresso antes do commit/push. Após configurar upstream, seguir CLAUDE.md no início/fim das próximas tarefas.

A integração de detailed-1 à UI continua apenas uma possibilidade futura e não está autorizada por este registro. Não trabalhar alternadamente nas duas pastas: a intenção é adotar este clone após a configuração e aprovação da publicação.
