<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="ko.md">한국어</a> ·
  <a href="ja.md">日本語</a> ·
  <a href="zh-CN.md">简体中文</a> ·
  <a href="zh-TW.md">繁體中文</a> ·
  <a href="es.md">Español</a> ·
  <strong>Português (Brasil)</strong> ·
  <a href="fr.md">Français</a>
</p>

<h1 align="center">
  <a href="https://crowdians.com/landing/en"><img src="../../docs/images/crowdians.svg" alt="Crowdians" width="100%"></a>
</h1>

<p align="center">
  <strong>Várias IAs. Uma só memória.</strong><br>
  Um diário de trabalho privado para registrar, do seu jeito, o que você decidiu com a IA e por quê.
</p>

<p align="center">
  <strong><a href="#web">Começar pela web</a></strong> ·
  <a href="https://crowdians.com/landing/en">Demonstração em inglês</a> ·
  <a href="#mcp">Conectar um app de IA</a> ·
  <a href="#local">Testar a CLI</a> ·
  <a href="https://crowdians.com/en/docs">Guias em inglês</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/images/crowdians-demo-en.png">
    <img src="../../docs/images/crowdians-demo-en.gif" alt="Reviso e salvo no Crowdians o rascunho enviado pelo Claude Code, busco por “frete” e pergunto ao Codex por que escolhemos o carrinho." width="100%">
  </picture>
  <br><sub>Demonstração de 20 segundos em inglês com dados de exemplo · <a href="#example">Ler a nota em português</a></sub>
</p>

## O que é o Crowdians?

Você pode discutir uma ideia com o Claude e pedir ao Codex que a implemente. O Crowdians reúne por projeto as decisões, os motivos e o que cada assistente alterou.

Escreva suas notas ou peça um rascunho à IA. Você escolhe o que guardar da caixa de entrada e quais repositórios cada assistente pode consultar.

- **Ao planejar uma funcionalidade**, anote quais alternativas descartou e por quê.
- **Ao retomar a correção de um erro**, veja o que a IA alterou, o que testou e o que ainda falta verificar.
- **Ao rever uma decisão**, abra [a versão que você consultou](https://crowdians.com/en/docs/features/links), mesmo que o documento já tenha mudado.

<a name="example"></a>

### Por que decidimos mostrar o frete no carrinho?

O código mostra onde aparece a estimativa. A nota da semana passada explica por que descartamos a página do produto.

> **Decidi mostrar a estimativa de frete ao lado do total do pedido**
>
> Das oito pessoas que entrevistamos, cinco só viram o valor do frete na hora de pagar. Para estimar o frete, precisamos do total do pedido. Na página do produto só aparece o preço de um item.
>
> O Claude sugeriu mostrar a estimativa no carrinho. Escolhi o espaço ao lado do total. Ainda falta decidir qual endereço usar no cálculo.

Depois de adicionar a nota ao seu repositório no Crowdians, você pode relê-la ou pedir ao Codex que procure o motivo antes de implementar o pagamento no aplicativo.

<a name="web"></a>

## Experimente no navegador sem instalar nada

1. [Entre ou crie uma conta](https://crowdians.com/login) e [crie um repositório privado](https://crowdians.com/repositories?create=repository) para as notas. Você pode conectar a IA depois.
2. [Crie um documento](https://crowdians.com/repositories?create=document) com o título **Quatro vagas na primeira aula de cerâmica**. Escreva “Temos quatro tornos. Com seis alunos, dois teriam que esperar.” Salve o documento diretamente, sem passar pela caixa de entrada.
3. [Pesquise por “tornos”](https://crowdians.com/search?q=tornos). Mesmo que você esqueça o título, basta lembrar o motivo para encontrar a decisão.

<a name="mcp"></a>

## Use as mesmas notas em diferentes aplicativos de IA

Siga o [guia de conexão do seu aplicativo](https://crowdians.com/en/docs/mcp). Se ele pedir o endereço do servidor MCP remoto, use a URL abaixo.

```text
https://mcp.crowdians.com/mcp
```

1. Entre no Crowdians e crie ou escolha um repositório. Autorize **Submit drafts** para enviar rascunhos e **Read documents** para pesquisar.
2. Diga ao assistente “Escolhemos o carrinho porque o frete depende do total do pedido. Registre isso no Crowdians.”
3. Na caixa de entrada, [revise o rascunho](https://crowdians.com/en/docs/review), faça os ajustes necessários e adicione a nota aos seus documentos.
4. Em uma nova conversa com acesso ao mesmo repositório, pergunte “Por que escolhemos o carrinho para mostrar o frete? Procure no Crowdians.”

<details>
<summary>Instalar o plugin do Codex ou do Antigravity</summary>

**[Codex](../../plugins/crowdians/README.md)**

```sh
codex plugin marketplace add Crowdians/crowdians-oss
codex plugin add crowdians@crowdians
```

Reinicie o Codex e entre no Crowdians quando solicitado.

**[Antigravity](../../antigravity/crowdians/README.md)**

Clone este repositório e execute os comandos no diretório raiz.

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

Os dois plugins usam o serviço hospedado pelo Crowdians. Se você já adicionou esse servidor MCP manualmente, mantenha apenas uma conexão.

</details>

<details>
<summary>Ver a caixa de entrada, os resultados da busca e a CLI local</summary>

As capturas da web mostram a interface em coreano. Os dados são ilustrativos.

<p align="center">
  <a href="../../docs/images/cr_review.jpg"><img src="../../docs/images/cr_review.jpg" width="48%" alt="Revisão de um rascunho sobre formas de pagamento"></a>
  <a href="../../docs/images/cr_search.jpg"><img src="../../docs/images/cr_search.jpg" width="48%" alt="Resultados de busca por documentos sobre frete"></a>
</p>
<p align="center">
  <a href="../../docs/images/crowdians-cli.png"><img src="../../docs/images/crowdians-cli.png" width="78%" alt="Busca e leitura de rascunhos Markdown no terminal"></a>
</p>

</details>

<a name="local"></a>

## Teste no seu computador sem criar conta

Com o **Node.js 22.24.0 ou posterior** instalado, execute os comandos em uma pasta vazia. Este exemplo não ativa o registro automático.

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
echo "O frete depende do total do pedido." | crowdians save "Mostrar o frete no carrinho"
crowdians find "frete"
```

O resultado deve incluir **Mostrar o frete no carrinho**. Use o ID exibido no comando `crowdians show <ID>` para ler a nota.

Quer que seu assistente escreva o próximo rascunho? [Ative os hooks do projeto](https://crowdians.com/en/docs/cli) para Claude Code, Codex ou Antigravity. Você também pode [conectar um cliente MCP local](../../apps/mcp/LOCAL.md).

## Onde ficam meus dados?

O Crowdians não envia automaticamente a conversa inteira. Para sugerir o tipo de documento, o serviço pode encaminhar o título e o texto dos rascunhos enviados a um modelo externo via OpenRouter. [Veja quais dados são transmitidos](https://crowdians.com/en/docs/privacy).

- **Rascunhos locais.** A CLI salva o texto em Markdown em `.crowdians/drafts/` e os títulos, o histórico de revisões e o status de envio em `.crowdians/state.json`.
- **Envio pela CLI.** Depois de [entrar e vincular um repositório](../../apps/cli/README.md#accounts-and-repositories), `crowdians submit <ID>` envia os rascunhos selecionados, as revisões pendentes, os links e as referências aos commits associados para a caixa de entrada.
- **MCP remoto.** O aplicativo envia ao Crowdians os dados que as ferramentas recebem, como o texto dos rascunhos e os termos de busca. Os rascunhos vão direto para a caixa de entrada. Você escolhe quais viram documentos pesquisáveis.

## Como contribuir

Ficou com dúvida em alguma etapa? [Abra uma issue](https://github.com/Crowdians/crowdians-oss/issues) e conte qual aplicativo usou, o que esperava e o que aconteceu. Não inclua conversas ou credenciais. [Comunique problemas de segurança em particular](../../SECURITY.md).

Se você melhorar o código ou a tradução, abra um pull request e conte como verificou o resultado.

Para explorar o código, execute `node apps/cli/cli.mjs --help` na raiz do repositório ou consulte o [guia de desenvolvimento](../../DEVELOPMENT.md).

| Componente | Por onde começar |
| --- | --- |
| [CLI](../../apps/cli/README.md) | [Hooks dos agentes](../../apps/cli/agents.mjs) · [Arquivos Markdown](../../apps/cli/draft-files.mjs) · [Testes de registro](../../apps/cli/test/recording.test.mjs) |
| [MCP](../../apps/mcp/README.md) | [Limites do projeto](../../apps/mcp/local.mjs) · [Ferramentas remotas](../../apps/mcp/server.mjs) |
| Web · Next.js | [Funcionamento da caixa de entrada](../../apps/web/src/features/review) |
| [API](../../apps/api/README.md) · FastAPI | [Atualizações simultâneas de consentimento](../../apps/api/src/crowdians_api/presentation/analytics.py) · [Métricas de uso](../../apps/api/src/crowdians_api/infrastructure/analytics.py) · [Testes de limites](../../apps/api/tests/test_plan_trial.py) |

<details>
<summary>O que está incluído no código público?</summary>

Configurações de produção, contas, credenciais e dados de usuários ficam de fora. A versão pública usa imagens alternativas, fontes do sistema e modelos de textos legais.

Por padrão, a CLI e os exemplos de conexão usam o serviço hospedado pelo Crowdians. Se usar seu próprio servidor, confira os endereços e as permissões e substitua os termos de uso, o aviso de privacidade e os dados do responsável pelo serviço.

</details>

## Licenças

- [AGPL-3.0-only](../../LICENSES/AGPL-3.0-only.txt) · Web, API, documentação e demais arquivos próprios, com as exceções abaixo.
- [Apache-2.0](../../LICENSES/Apache-2.0.txt) · CLI, MCP, plugins, Antigravity e configurações do catálogo de plugins.

Veja as [licenças por caminho](../../LICENSE) e os [avisos de terceiros](../../THIRD_PARTY.md). Os direitos sobre o nome e os logotipos do Crowdians estão reservados.
