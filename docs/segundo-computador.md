# Continuar em outro computador — roteiro para Messi

## Antes de começar

O projeto está em https://github.com/yonleo/futbola (público). Identificar-se como Messi ajuda a contextualizar a conversa, mas não comprova conta GitHub nem concede permissão de escrita. Cada colaborador usa suas próprias contas GitHub e Claude; nunca envie senhas, tokens ou códigos de autenticação pelo chat.

A implementação integrada foi incorporada à `main` pelo PR inicial. A branch `feat/motor-detalhado-interface` contém também a correção posterior de exportação de saves com muitas decisões, em revisão separada: https://github.com/yonleo/futbola/pull/2. Os comandos abaixo clonam essa branch com a correção; depois de sua incorporação, pode-se partir da main atualizada. Confira o estado atual do remoto antes de escolher a branch. O Git não transfere o histórico do chat nem a memória do assistente: leia `CLAUDE.md` e `PROGRESSO.md` da branch correta.

## O que autorizar no novo computador

1. Autorize o assistente a verificar versões de Git/Node/npm e os arquivos da pasta escolhida. Ainda não existe pasta do projeto? Escolha uma pasta NOVA, como `Documentos\futbola` ou `Desktop\futbola`; a pasta não precisa se chamar Brasfoot.
2. Se faltarem ferramentas, autorize instalar Git e Node LTS compatível (Node 22 ou superior; a validação deste computador usou Node 26.15.0). GitHub CLI é opcional. Administrador/instalador e autenticação são aprovados por você no seu computador, não por compartilhamento de credenciais.
3. Autorize clonar o repositório no destino escolhido e conceda acesso a essa pasta no Claude Code. Não autorize sobrescrever uma pasta existente nem misturar históricos automaticamente.
4. Para enviar código ao repositório original, peça ao responsável que convide sua **conta GitHub real** como colaborador e aceite o convite. Ler/clonar um repositório público não exige esse convite; escrever exige. Use login pelo navegador/Git Credential Manager ou `gh auth login` na sua própria máquina. Se não houver escrita, combine fork/pull request com o responsável.
5. Autorize `npm ci` após conferir o checkout e o lockfile, a importação da base autorizada e os testes/build. Os comandos só devem rodar na cópia do projeto, nunca dentro de arquivos de referência/legado.
6. Defina uma tarefa pequena e autorize sua implementação em branch própria. Commit/push dependem do escopo combinado e das permissões da sua conta; **não há autorização para merge em main ou force push**.

## Clonar a implementação disponível

Em PowerShell, na pasta-pai escolhida e sem uma subpasta `futbola` já existente:

```powershell
git clone --branch feat/motor-detalhado-interface https://github.com/yonleo/futbola.git futbola
```

```powershell
Set-Location futbola
```

Verifique os arquivos e a situação real:

```powershell
git status --short --branch
```

```powershell
git remote -v
```

```powershell
git branch -vv
```

Com árvore limpa, remoto correto e upstream configurado, siga a rotina de `git fetch` e `git pull --ff-only` descrita em `docs/colaboracao-github.md`. Crie uma branch da sua tarefa a partir da implementação correta, sem editar a branch de outra pessoa em paralelo. Não copie `.git`, `node_modules`, configurações pessoais ou saves de outro computador. Configure nome/e-mail dos commits com seus próprios dados na cópia local.

## Dependências e dados (obrigatórios)

```powershell
npm ci
```

O repositório **não inclui** `src/data/brazil-mvp.json`, escudos gerados, ZIP, builds ou referências antigas. Obtenha separadamente uma cópia autorizada do pacote Brasfoot Next 2027.15 e guarde o ZIP fora da pasta de código. Não execute scripts do conteúdo do ZIP. Leia `docs/dados-locais.md`; o importador do próprio projeto lê a fonte:

```powershell
npm run import:data -- "C:\caminho\database-main.zip"
```

Sem essa etapa, o build/testes que importam os dados não estarão prontos. Não publique o ZIP ou o JSON gerado por conveniência. Licenças/atribuição estão em `docs/fonte-de-dados.md` e `public/dados/LICENSE.txt`.

```powershell
npm run check
```

```powershell
npm run test:standalone
```

```powershell
npm run dev
```

Abra o endereço local do Vite. Inicie uma carreira e escolha **Ativar motor detalhado** se quiser usar táticas, substituições e notas. Saves são arquivos manuais separados: o Git não os transfere. v1 continua aceito; v2 não abre no HTML mínimo. Exporte antes de fechar e guarde backups fora do repositório.

Os testes de navegador usam Edge instalado. Com o servidor ativo, execute `npm run test:browser` em outro terminal; outros sistemas precisam ajustar o navegador do Playwright explicitamente. Não presuma que passou sem executar.

## Primeiro pedido no novo chat

> Sou Messi, estou no segundo computador e ainda não tenho a pasta do projeto. Quero colaborar em https://github.com/yonleo/futbola. Confira as ferramentas e o remoto, ajude a escolher uma pasta nova e peça acesso antes de agir nela. A integração já está na main; a branch feat/motor-detalhado-interface inclui a correção posterior do save enquanto o PR de correção não for incorporado. Use minha própria conta GitHub; não peça tokens pelo chat. Depois do clone, leia CLAUDE.md, PROGRESSO.md, docs/segundo-computador.md e docs/dados-locais.md. Preserve arquivos locais, explique dependências/dados e valide o jogo antes de começar minha tarefa. Não execute legado, não envie dados privados e não faça merge em main.

## Rotina de colaboração

No início: status/branch/upstream/remoto; preservar mudanças existentes; sincronizar apenas quando seguro. No fim: executar verificações pertinentes, atualizar `PROGRESSO.md`, revisar diff, adicionar apenas arquivos da tarefa, commit descritivo e push da própria branch quando autorizado. Use pull request e combine áreas distintas com o responsável. Se houver divergência, conflito ou falta de permissão, pare a sincronização e explique; nunca contorne com reset, descarte, rebase automático ou force push.
