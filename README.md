<p align="center">
  <strong>English</strong> ·
  <a href="docs/readme/ko.md">한국어</a> ·
  <a href="docs/readme/ja.md">日本語</a> ·
  <a href="docs/readme/zh-CN.md">简体中文</a> ·
  <a href="docs/readme/zh-TW.md">繁體中文</a> ·
  <a href="docs/readme/es.md">Español</a> ·
  <a href="docs/readme/pt-BR.md">Português (Brasil)</a> ·
  <a href="docs/readme/fr.md">Français</a>
</p>

<h1 align="center">
  <a href="https://crowdians.com/landing/en"><img src="docs/images/crowdians.svg" alt="Crowdians" width="100%"></a>
</h1>

<p align="center">
  <strong>Many AIs. One memory.</strong><br>
  A private journal of your work with AI, written in your own words.
</p>

<p align="center">
  <strong><a href="#web">Start on the web</a></strong> ·
  <a href="https://crowdians.com/landing/en">See the demo</a> ·
  <a href="#mcp">Connect an AI app</a> ·
  <a href="#local">Try the CLI</a> ·
  <a href="https://crowdians.com/en/docs">Guides</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/crowdians-demo-en.png">
    <img src="docs/images/crowdians-demo-en.gif" alt="Claude Code sends a draft to Crowdians. After I review and add it, I can search for shipping and ask Codex why we chose the cart." width="100%">
  </picture>
  <br><sub>20-second demo with sample data · <a href="#example">Read the note</a></sub>
</p>

## What is Crowdians?

You planned a feature with Claude and built it with Codex. A week later, which chat explains why you chose that approach? Crowdians keeps each project’s decisions, the reasons behind them, and your assistants’ changes in one place.

Write a note yourself or ask a connected assistant for a draft. You decide which drafts to keep from your inbox and which repositories each assistant can read.

- **Planning a feature?** Note which alternatives you ruled out and why.
- **Returning to a bug?** Check what the assistant changed, what it tested, and what’s still open.
- **Revisiting a decision?** Follow a [link to the exact revision](https://crowdians.com/en/docs/features/links) you relied on, even if the source has changed since.

<a name="example"></a>

### Why did we put shipping costs in the cart?

The code tells you where the estimate appears. Last week’s note explains why we ruled out the product page.

> **I chose to show shipping next to the order total**
>
> Five of the eight shoppers we interviewed didn’t see shipping costs until checkout. We need the order total to estimate shipping, and the product page only shows one item.
>
> Claude suggested the cart. I picked the spot beside the total. We still need to decide which address to use.

Once you add the note to your Crowdians repository, you can reread it yourself or ask Codex to find the reason before it builds the mobile checkout.

<a name="web"></a>

## Write your first note in a browser

1. [Sign in or create an account](https://crowdians.com/login), then [create a private repository](https://crowdians.com/repositories?create=repository). It’s a space for your notes. You can start without installing anything or connecting an AI.
2. [Write a document](https://crowdians.com/repositories?create=document) titled **Four spots in our first pottery class**. Add “We have four wheels. With six students, two would have to wait.” A note you write yourself skips the inbox when you save it.
3. [Search for “wheels”](https://crowdians.com/search?q=wheels). Even if you forget the title, a detail from the note can lead you back to the decision.

<a name="mcp"></a>

## Use the same decisions across AI apps

Follow the [connection guide for your app](https://crowdians.com/en/docs/mcp). If it asks for the remote MCP server URL, enter the address below.

```text
https://mcp.crowdians.com/mcp
```

1. Sign in to Crowdians and create or choose a repository. Allow **Submit drafts** to record and **Read documents** to search.
2. Ask your assistant, “We chose the cart because shipping depends on the order total. Record that in Crowdians.”
3. In your inbox, [review the draft](https://crowdians.com/en/docs/review), edit it if needed, and add it to your documents.
4. In a new chat with access to the same repository, ask “Search Crowdians. Why did we choose the cart for shipping?”

<details>
<summary>Install the Codex or Antigravity plugin</summary>

**[Codex](plugins/crowdians/README.md)**

```sh
codex plugin marketplace add Crowdians/crowdians-oss
codex plugin add crowdians@crowdians
```

Restart Codex, then sign in to Crowdians when prompted.

**[Antigravity](antigravity/crowdians/README.md)**

Clone this repository and run the commands from its root.

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

Both plugins connect to the hosted service. If you added the same MCP server manually, keep just one connection.

</details>

<details>
<summary>See the review inbox, search results, and local CLI</summary>

The web screenshots show the Korean interface. The examples use sample data.

<p align="center">
  <a href="docs/images/cr_review.jpg"><img src="docs/images/cr_review.jpg" width="48%" alt="Reviewing a draft about payment methods"></a>
  <a href="docs/images/cr_search.jpg"><img src="docs/images/cr_search.jpg" width="48%" alt="Searching for documents about shipping costs"></a>
</p>
<p align="center">
  <a href="docs/images/crowdians-cli.png"><img src="docs/images/crowdians-cli.png" width="78%" alt="Listing and reading local Markdown drafts in the terminal"></a>
</p>

</details>

<a name="local"></a>

## Try it locally without an account

With **Node.js 22.24.0 or later**, run these commands in an empty folder. This example leaves automatic recording off.

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
echo "Shipping depends on the order total." | crowdians save "Show shipping in the cart"
crowdians find "shipping"
```

You should see **Show shipping in the cart** in the results. Run `crowdians show <ID>` with the ID from the result to read the note.

Want your coding assistant to write the next draft? [Enable project hooks](https://crowdians.com/en/docs/cli) for Claude Code, Codex, or Antigravity. You can also [connect an MCP client locally](apps/mcp/LOCAL.md).

## Where does my work go?

Crowdians doesn’t automatically upload your entire chat. To suggest a document type, it may send the title and text of a submitted draft to an external model via OpenRouter. [See what gets sent](https://crowdians.com/en/docs/privacy).

- **Local drafts.** The CLI stores Markdown in `.crowdians/drafts/` and titles, revision history, and submission status in `.crowdians/state.json`.
- **When you submit.** After you [sign in and link a repository](apps/cli/README.md#accounts-and-repositories), `crowdians submit <ID>` sends the selected drafts, their unsent revisions, links, and associated commit references to your inbox.
- **Remote MCP.** Your app sends tool inputs such as draft text and search terms to Crowdians. Drafts go straight to the inbox. You decide which ones become searchable documents.

## Contribute

Found a confusing step? [Open an issue](https://github.com/Crowdians/crowdians-oss/issues) describing the app you used, what you expected, and what happened. Leave out conversations and credentials. [Report security issues privately](SECURITY.md).

For code or translation changes, open a pull request and describe how you checked the result.

To explore the code, run `node apps/cli/cli.mjs --help` from the repository root or follow the [development guide](DEVELOPMENT.md).

| Component | Where to start |
| --- | --- |
| [CLI](apps/cli/README.md) | [Agent hooks](apps/cli/agents.mjs) · [Markdown files](apps/cli/draft-files.mjs) · [Recording tests](apps/cli/test/recording.test.mjs) |
| [MCP](apps/mcp/README.md) | [Project boundaries](apps/mcp/local.mjs) · [Remote tools](apps/mcp/server.mjs) |
| Web · Next.js | [How the inbox works](apps/web/src/features/review) |
| [API](apps/api/README.md) · FastAPI | [Concurrent consent updates](apps/api/src/crowdians_api/presentation/analytics.py) · [Usage metrics](apps/api/src/crowdians_api/infrastructure/analytics.py) · [Boundary tests](apps/api/tests/test_plan_trial.py) |

<details>
<summary>What’s included in the public source?</summary>

Production configuration, accounts, credentials, and user data are excluded. The public build uses substitute graphics, system fonts, and sample legal pages.

The CLI and connection examples default to Crowdians’ hosted service. Before using your own server, check endpoints and permissions and replace the sample terms, privacy notice, and operator details.

</details>

## License

- [AGPL-3.0-only](LICENSES/AGPL-3.0-only.txt) · Web, API, documentation, and other first-party files outside the exceptions below.
- [Apache-2.0](LICENSES/Apache-2.0.txt) · CLI, MCP, plugins, Antigravity, and marketplace configuration.

See the [license by path](LICENSE) and [third-party notices](THIRD_PARTY.md). The Crowdians name and logos are reserved.
