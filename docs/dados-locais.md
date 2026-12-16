# Preparar pacotes de dados locais sem publicá-los

Este repositório publica código, testes e documentação, não o ZIP da fonte, pacotes gerados com escudos, saves ou executáveis/HTML compilado. Não há download automático. A aplicação React busca `dados/manifest.json` em tempo de execução; dados não entram por import estático no seu bundle. Os arquivos locais de `public/dados/` são servidos pelo Vite e copiados para `dist/dados/` no build: continuem fora do Git e revisem direitos antes de distribuir um build.

## Preparação em cada computador

1. Instale Node.js compatível (22 LTS ou superior) e execute `npm ci` na raiz.
2. Obtenha uma cópia autorizada do ZIP de dados compatível documentado em `fonte-de-dados.md`, por canal separado. Não adicione o ZIP ao Git. Não use saves pessoais como base de teste.
3. Gere o pacote com o importador próprio, passando o caminho absoluto do ZIP:

```powershell
npm run import:data -- "C:\caminho\database-main.zip"
```

O importador lê TOML/CSV/imagens do ZIP, sem extrair nem executar conteúdo. Mantém o recorte de 20 clubes brasileiros de maior nível, não a composição oficial da Série A. Gera `public/dados/bra.json`, atualiza `public/dados/manifest.json` e grava o relatório local `docs/importacao-mvp.json`. Não sobrescreve `src/data/brazil-mvp.json` nem uma licença existente; divergência de licença é aviso para revisão manual. Esses JSON são ignorados pelo Git. `public/dados/LICENSE.txt` é atribuição/licença versionada: mudanças exigem revisão. Não execute ferramentas a partir do diretório de um arquivo extraído não confiável.

### Converter explicitamente uma base clássica local existente

Sem ZIP disponível, pode provisionar o pacote a partir do dataset clássico já autorizado. Este comando **lê sem mover, apagar ou sobrescrever** a origem:

```powershell
node scripts/import-data.cjs --from-local "C:\caminho\brazil-mvp.json"
```

A conversão preserva valores, atributos e metadados originais, remapeando IDs/relações somente na nova saída externa. `toDataPackage` é a transformação exportada para testes; `writeDataPackage` valida antes de gravar. A CLI usa `bra` para o recorte brasileiro conhecido. Para uma origem personalizada use um namespace próprio, por exemplo `--namespace custom-owner`; apenas o país não garante identidade mundial. Não mescle pacotes com o mesmo namespace, mesmo que tenham nomes diferentes. Gerar novamente o mesmo namespace substitui explicitamente sua saída anterior no manifesto, não a base histórica.

## Contratos e validação em runtime

Manifesto versão 1:

```json
{"version":1,"packages":[{"id":"bra","namespace":"bra","path":"bra.json","name":"Nome da fonte"}]}
```

`path` é relativo à pasta do manifesto em `public/dados`, com segmentos alfanuméricos, `_` ou `-` e extensão `.json`. Subpastas são permitidas. URLs externas, caminhos absolutos, `..`, percent-encoding, barras invertidas, query/hash e referência ao próprio manifesto são rejeitados. IDs, namespace e caminhos repetidos no manifesto são erros. O fetch rejeita redirecionamentos e envia apenas credenciais da mesma origem.

Cada pacote usa `schemaVersion: 2`, `namespace`, `source`, `competitions[]` e `clubs[]`. `source` inclui nome, versão, `importedAt` ISO, contagens de clubes/jogadores e opcionalmente SHA-256/licença da origem. `competitions[]` inclui `id`, `name`, `season`, `selection`, `doubleRound`, `tier`, `promotionSlots`, `relegationSlots`, `clubIds`. Faixas são metadados, não implementação de próxima temporada/acesso/rebaixamento. Os contratos Zod puros estão em `src/domain/dataset.ts`; a única camada fetch está em `src/data/loadPackages.ts`.

- IDs de clube: `bra:corinthians`; jogador: `bra:corinthians:nome-normalizado`; competição: `bra:bra-mvp`. Homônimos no clube recebem sufixo hash determinístico de 12 caracteres, derivado da identidade original. Colisões não são resolvidas silenciosamente. O ID de origem não é recalculado quando o atleta troca de clube numa carreira.
- Namespace próprio, relações exatas, IDs globalmente únicos entre clubes/jogadores/competições, contagens, pelo menos um goleiro/dez jogadores de linha por clube, atributos e campos compatíveis com o save são verificados. Nomes de propriedades reservadas não são aceitos como segmentos.
- Sem os metadados novos de formato, preserva-se a validação histórica de participação disjunta. Com `format: "league"`/`"cup"`, um clube pode jogar uma liga e copas carregadas, nunca duas ligas simultâneas. Participante inexistente, repetido ou dois jogos do clube na mesma data são erros. Datas explícitas, início/intervalo, desempates e prêmios são opcionais; calendário configurado também é validado quando `format` fica implícito. Números ímpares usam folgas, sem jogos falsos. Veja [calendario-competicoes.md](calendario-competicoes.md) para regras, campos e limites de agenda.
- Limites atuais: 32 pacotes/competições, 32 clubes por competição, 512 clubes e 20 mil atletas no conjunto, 100 atletas por clube, manifesto de 64 KiB, pacote de 16 MiB e carga total de 32 MiB. Leitura de streams aplica os limites inclusive sem Content-Length. Escudos aceitam somente PNG base64, até 150 mil caracteres. IDs têm até 100 caracteres para também caber nos IDs derivados de fixtures do codec.
- `loadDataPackages({ signal?, fetch?, manifestUrl? })` retorna `Promise<ModernDataset>`. O padrão é `./dados/manifest.json`. `fetch` é injetável para testes e `AbortSignal` cancela a carga. JSON entra como `unknown`, não por cast confiável.
- A política é **tudo ou nada**: qualquer pacote inválido/ausente/duplicado rejeita a carga inteira com `DataPackageError` (`code`, `message`, `packageId?`, `path?`). A interface deve mostrar a mensagem e permitir tentar novamente. Nunca omitir um pacote inválido e apresentar banco parcial como completo.
- Vários pacotes válidos concatenam competições/clubes sem sobrescrita; o resultado usa namespace interno `merged` (reservado, não permitido em arquivo individual), fonte agregada e `provenance[]` com metadados originais. A importação não cria carreira nem modifica seus saves.

## Base histórica e testes

`src/data/brazil-mvp.json` continua uma entrada local separada para a alternativa HTML mínima e regressões históricas; não é movida nem recebe novos IDs. Os testes antigos esperam Brasfoot Next 2027.15, 20 clubes/648 atletas e hashes determinísticos. O importador agora só gera pacote moderno: para preparar esses testes em outra máquina, obtenha separadamente uma cópia autorizada da base histórica compatível. Não regrave a fixture histórica com IDs modernos para satisfazer imports.

Para executar o teste de parsing contra a fonte real, configure o caminho na sessão de terminal:

```powershell
$env:BRASFOOT_SOURCE_ZIP = "C:\caminho\database-main.zip"
```

Sem ZIP, somente esse teste de integração é explicitamente ignorado. Os demais testes antigos ainda exigem a base histórica. Os testes novos `tests/dataPackages.test.ts` usam exclusivamente fixtures sintéticas e fetch injetado, sem dados pessoais nem rede. Execute-os com `node --import tsx --test tests/dataPackages.test.ts`; a validação completa do projeto é responsabilidade do fluxo de integração.

## O que nunca adicionar

`referencias/`, `node_modules/`, `dist/`, `test-results/`, `playwright-report/`, `Jogar-Brasfoot.html`, JSON de `public/dados/`, dataset/relatório gerados, `.claude/launch.json`, `.claude/settings.local.json`, credenciais e saves pessoais. O lockfile é configuração reproduzível e deve ser versionado. A inclusão futura de dados/escudos exige revisão de direitos e autorização explícita; a visibilidade pública não resolve a licença de marcas.

## Preparação deste incremento

A base clássica local foi lida pelo adaptador explícito para gerar `public/dados/bra.json` e o manifesto, validados com 20 clubes/648 atletas. A origem foi preservada no mesmo caminho, com os IDs clássicos. ZIP e referências legadas não foram executados. Os arquivos gerados permanecem ignorados; não há dados reais nos novos testes.
