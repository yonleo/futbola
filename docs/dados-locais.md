# Preparar dados locais sem publicá-los

Este repositório publica código, testes e documentação, não o ZIP da fonte, dataset gerado com escudos, saves ou executáveis/HTML compilado. Não há download automático. `src/data/brazil-mvp.json` é entrada gerada necessária ao build e a testes; ausência deve ser resolvida antes de executar a aplicação.

## Preparação em cada computador

1. Instale Node.js compatível (22 LTS ou superior) e execute `npm ci` na raiz.
2. Obtenha uma cópia autorizada do ZIP de dados compatível documentado em `fonte-de-dados.md`, por canal separado. Não adicione o ZIP ao Git. Não use saves pessoais como base de teste.
3. Gere o dataset com o importador próprio, passando o caminho absoluto do ZIP como argumento:

```powershell
npm run import:data -- "C:\caminho\database-main.zip"
```

O importador lê o ZIP sem executar conteúdo e grava `src/data/brazil-mvp.json`, `docs/importacao-mvp.json` e a licença da fonte. Os dois primeiros são ignorados pelo Git. `public/dados/LICENSE.txt` é versionada como atribuição/licença: se mudar, revise a diferença antes de adicionar. Não execute ferramentas a partir do diretório de um arquivo extraído não confiável.

4. Para executar também o teste de parsing contra a fonte real, configure o caminho na sessão de terminal:

```powershell
$env:BRASFOOT_SOURCE_ZIP = "C:\caminho\database-main.zip"
```

Sem ZIP disponível, somente esse teste de integração é explicitamente marcado como ignorado. Os demais testes ainda exigem dataset local; não são silenciosamente pulados. A base esperada pelos testes históricos é Brasfoot Next 2027.15, 20 clubes/648 atletas e hashes determinísticos; outra base exige revisão consciente das expectativas.

5. Execute `npm run check`, `npm run test:standalone` e `npm run dev`. Para testes reais de navegador, gere antes o HTML com `npm run build:standalone`, mantenha o Vite ativo e execute `npm run test:browser` em outro terminal. Edge instalado é o canal configurado.

## O que nunca adicionar

`referencias/`, `node_modules/`, `dist/`, `test-results/`, `playwright-report/`, `Jogar-Brasfoot.html`, dataset/relatório gerados, `.claude/launch.json`, `.claude/settings.local.json`, credenciais e saves pessoais. O lockfile é configuração reproduzível e deve ser versionado. A inclusão futura de dados/escudos exige nova revisão de direitos e autorização explícita; a visibilidade pública não resolve a licença de marcas.

## Preparação inicial feita neste computador

O dataset local já existente na pasta Brasfoot foi copiado somente para o caminho ignorado desta cópia para validar o código sem publicar dados. O ZIP permanece na pasta original e pode ser referenciado por variável de ambiente; não foi copiado ao clone. A pasta Brasfoot original não foi sobrescrita.
