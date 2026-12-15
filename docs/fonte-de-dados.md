# Fonte de dados — Brasfoot Next

## Material analisado

Arquivo ZIP fornecido pelo responsável pelo projeto, identificado como `database-main.zip`. A listagem do arquivo contém 11.507 entradas no total. Na contagem dos arquivos, aparecem 6.332 PNG, 1.635 TOML, 1.609 CSV, um YAML, um Markdown e um arquivo sem extensão. Esses totais descrevem o ZIP analisado e podem mudar em versões futuras.

## Estrutura observada

O README incluído descreve estes caminhos e conteúdos:

```text
manifest.toml
clubs/<país>/<clube>/club.toml
clubs/<país>/<clube>/squad.csv
clubs/<país>/<clube>/youth.csv                  (quando disponível)
clubs/<país>/<clube>/crest.png                  (quando disponível)
clubs/<país>/<clube>/kit.png, kit2.png, kit3.png (quando disponíveis)
leagues/<país>.toml
state-leagues/<estado>.toml
national-teams/<país>/...
trophies/<tipo>/<nome>.png
```

A amostra inspecionada de `club.toml` contém nome, país, nível, reputação, cores, estádio (nome e capacidade) e técnico (nome e país). A amostra de `squad.csv` tem cabeçalho `name,position,side,age,country,potential,starter,star,world_class,trait1,trait2`. Não assumir que todo clube tem exatamente os mesmos arquivos opcionais; o importador deve lidar com arquivos ausentes.

O README do pacote declara, na versão incluída, 1.236 clubes de 132 países, 34 ligas nacionais configuradas, 27 estaduais, 34.895 jogadores, 224 seleções e 292 troféus. São números informados pelo README do ZIP, não uma verificação independente dos registros e nem uma promessa de que outras versões terão os mesmos totais.

## Implicações para a arquitetura do importador

- Tratar pastas/códigos de país e identificadores de clube como chaves externas, sem depender de nomes exibidos como identidade única.
- Fazer parsing de TOML e CSV com bibliotecas apropriadas à stack escolhida, preservando caracteres Unicode.
- Validar cabeçalhos, tipos, valores permitidos e relações entre clubes, jogadores e competições; produzir erros com caminho do arquivo e, para CSV, número da linha quando possível.
- Respeitar imagens opcionais. Não tornar escudo ou uniforme requisito para carregar um clube.
- Descobrir no conteúdo real a codificação, delimitador e regras específicas de cada arquivo antes de fixar o parser.
- Ler também `manifest.toml`, arquivos de liga/estadual e o README de especificação referenciado pela fonte antes de finalizar contratos.
- Manter os dados importados como base de origem somente leitura; a carreira deve copiar/transformar o necessário para seu próprio estado persistido.
- A licença indicada no README é Creative Commons Atribuição-CompartilhaIgual 4.0 para os dados do repositório. O mesmo README ressalva que nomes, escudos, camisas e marcas pertencem aos respectivos titulares. Confirmar obrigações de atribuição e compatibilidade antes de distribuir o jogo ou os dados empacotados.

## Próxima verificação técnica

Antes da implementação do importador, escolher stack e inspecionar amostras adicionais: `manifest.toml`, ao menos uma liga nacional, uma liga estadual, um clube brasileiro, um `youth.csv` quando existente, e arquivos com dados/imagens opcionais ausentes. Depois, escrever testes de parsing e validação para esses casos e executar uma varredura completa do pacote.

## Fonte

Conteúdo do ZIP `database-main.zip` fornecido pelo usuário nesta conversa, especialmente `README.md`, `clubs/alb/fk-kukesi/club.toml` e `clubs/alb/fk-kukesi/squad.csv`. Os detalhes aqui registrados refletem apenas a versão contida nesse arquivo; não indicam consulta a uma versão remota atualizada.
