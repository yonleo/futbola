# Colaboração em dois computadores com GitHub

## Destino e limites desta preparação

O responsável confirmou https://github.com/yonleo/futbola, público. Em 15/12/2026, foi clonado em Documents/futbola, preservando a pasta Brasfoot original. O código inicial foi publicado em setup/importacao-projeto; a integração está em feat/motor-detalhado-interface. Os PRs anteriores de integração, correção de save e central ao vivo já foram incorporados remotamente à main. A gestão v3 é trabalho separado em feat/gestao-competicoes-mercado. Confira o estado real antes de escolher a base de outra tarefa. Consulte PROGRESSO.md e o remoto real para o estado atual. Este guia não autoriza enviar todo o diretório sem revisão. Para instalação do zero no segundo computador, veja `docs/segundo-computador.md`.

O Git transfere arquivos versionados, não o histórico de conversa ou a memória do Claude. `CLAUDE.md` contém regras duradouras; `PROGRESSO.md` é o resumo do estado e da passagem de trabalho. Os documentos técnicos detalham contratos e decisões. Todas as pessoas devem abrir a pasta do mesmo repositório no Claude Code e usar sua própria conta GitHub, com acesso de colaborador aceito.

## Verificação inicial no Windows

No terminal da pasta Brasfoot, peça ao Claude Code para executar `git --version`, `git status --short --branch`, `git remote -v` e `git branch -vv`. Se a pasta não for repositório, pare antes de fazer pull ou criar commits. Não crie um novo histórico sem antes verificar se o repositório GitHub já contém arquivos.

Git precisa estar instalado em cada computador. GitHub CLI é opcional: se disponível, `gh auth status` verifica autenticação e `gh auth login` abre o fluxo de autenticação. Também é possível usar Git Credential Manager ou SSH. Não compartilhe contas ou tokens entre colaboradores, nem escreva tokens em arquivos ou comandos com URL. Configure nome e e-mail dos commits na cópia local usando `git config user.name` e `git config user.email`; cada pessoa usa os próprios dados.

## Quando o remoto já tem arquivos

A alternativa mais segura para a primeira conexão é clonar em uma pasta nova, separada da Brasfoot já existente. No diretório Documentos, `git clone https://github.com/yonleo/futbola.git futbola` cria essa cópia. Não rode esse clone por cima de uma pasta com arquivos ou suponha que o clone transferiu mudanças que ainda só existem em Brasfoot.

Antes de editar na nova cópia, compare-a com Brasfoot. Preserve um backup local da versão atual e reconcilie diferenças; não copie `.git`, dependências, dist, credenciais ou saves. Se o remoto já tiver alterações de outro colaborador, mantenha-as e resolva diferenças com ele, em vez de substituir tudo pelo estado local. Peça revisão das diferenças antes do primeiro commit/push. Evite trabalhar alternadamente nas duas pastas depois: escolha uma cópia principal.

## Quando o remoto estiver vazio

Após confirmar no GitHub que está vazio e revisar o que será publicado, o Claude Code pode inicializar Git na pasta existente, definir a branch inicial, configurar origin para o destino informado e preparar um primeiro commit. A branch padrão e as configurações precisam ser verificadas, não presumidas. Revise todos os caminhos antes de adicionar. Não use force push para vencer um erro de histórico; erro de remoto com conteúdo significa que o caso deixou de ser repositório vazio.

A primeira publicação requer confirmação do responsável quanto ao destino, visibilidade e conteúdo. Referências de terceiros, ZIP da base, escudos e fontes antigas exigem avaliação de licença e tamanho antes de inclusão. Um repositório privado não elimina obrigações de licença. Dependências, relatórios gerados e dados privados não entram no versionamento. O `.gitignore` não remove arquivos já rastreados nem apaga um segredo do histórico: se houver credencial comprometida, revogar/substituir e tratar o histórico separadamente.

## Rotina ao começar

O assistente confere status, branch, upstream e remoto. Se houver alterações anteriores, não as descarta, oculta ou mistura automaticamente. Com árvore limpa e configuração correta, busca novidades e atualiza com fast-forward (`git fetch` e `git pull --ff-only`). A existência de alterações divergentes deve gerar explicação, não rebase ou merge silencioso. Após atualizar, relê `CLAUDE.md` e `PROGRESSO.md` e consulta os documentos do módulo.

Para trabalho simultâneo, usar branches separadas por tarefa e pull requests. Dividir arquivos por área ajuda, mas não garante ausência de conflito, especialmente em contratos, package-lock e PROGRESSO. Quando uma branch de tarefa precisa das mudanças de main, a incorporação deve ser decidida explicitamente; dar pull da própria branch não equivale a atualizar a partir de main.

## Rotina ao terminar

Atualizar o progresso com o que realmente mudou e foi testado. Conferir diffs e arquivos não rastreados. Selecionar explicitamente os arquivos da tarefa com `git add` por caminho, revisar `git diff --cached` e produzir commit descritivo. Não usar `git add .` como atalho sem revisar o diretório.

Após a primeira publicação autorizada, push da branch de trabalho faz parte da rotina aprovada. Confirmar destino e upstream e conferir resultado. Uma rejeição porque outra pessoa publicou não autoriza force push: manter o commit local, buscar o remoto e resolver a divergência com aprovação. Em branch de tarefa, abrir pull request e não fazer merge automaticamente em main. Informar branch, commit e se está realmente publicado; se faltar autenticação ou rede, avisar que o trabalho ficou apenas local.

## Primeiro pedido para o Claude Code

“Leia CLAUDE.md, PROGRESSO.md e docs/colaboracao-github.md. Quero configurar esta cópia para colaborar no repositório https://github.com/yonleo/futbola. Confira Git, autenticação, status, branch, upstream e remoto reais. Verifique se o remoto tem conteúdo e não inicialize nem misture históricos às cegas. Preserve alterações locais e saves. Prepare uma forma segura de conectar ou clonar em pasta nova e mostre diferenças e arquivos que seriam publicados. Confirme comigo o destino, a visibilidade e o conteúdo antes da primeira publicação. Não use force push, reset --hard nem execute o legado. Após a configuração, siga a rotina de atualizar antes de trabalhar e atualizar o progresso, commit e push ao terminar.”
