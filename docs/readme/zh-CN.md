<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="ko.md">한국어</a> ·
  <a href="ja.md">日本語</a> ·
  <strong>简体中文</strong> ·
  <a href="zh-TW.md">繁體中文</a> ·
  <a href="es.md">Español</a> ·
  <a href="pt-BR.md">Português (Brasil)</a> ·
  <a href="fr.md">Français</a>
</p>

<h1 align="center">
  <a href="https://crowdians.com/landing/en"><img src="../../docs/images/crowdians.svg" alt="Crowdians" width="100%"></a>
</h1>

<p align="center">
  <strong>多个 AI，一份共同的记忆。</strong><br>
  用自己的话，记下和 AI 一起做的决定以及背后的原因。
</p>

<p align="center">
  <strong><a href="#web">从网页版开始</a></strong> ·
  <a href="https://crowdians.com/landing/en">演示（英文）</a> ·
  <a href="#mcp">连接 AI 应用</a> ·
  <a href="#local">试用 CLI</a> ·
  <a href="https://crowdians.com/en/docs">指南（英文）</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/images/crowdians-demo-en.png">
    <img src="../../docs/images/crowdians-demo-en.gif" alt="在 Crowdians 中审核并保存 Claude Code 提交的草稿，搜索“运费”找到记录，再问 Codex 当时为什么选了购物车。" width="100%">
  </picture>
  <br><sub>20 秒英文演示，使用示例数据 · <a href="#example">阅读中文记录</a></sub>
</p>

## Crowdians 是什么？

你和 Claude 讨论方案，再请 Codex 实现。之后想知道为什么这样做、AI 实际改了什么，就可以翻看 Crowdians 中这个项目的私人工作笔记。

你可以自己写，也可以让已连接的 AI 起草。收件箱里的哪些草稿要保留、每个 AI 可以读取哪些仓库，都由你决定。

- **规划功能时**，记下放弃了哪些方案，以及放弃的原因。
- **接着排查问题时**，看清 AI 已经修改和测试了什么，还有哪些地方需要验证。
- **重新考虑决定时**，即使参考文档已经更新，也能打开[当时引用的版本](https://crowdians.com/en/docs/features/links)。

<a name="example"></a>

### 当时为什么决定在购物车里显示运费？

代码能告诉你运费显示在哪里。上周写下的这条笔记，还能帮你想起为什么没选商品详情页。

> **我决定把预估运费放在订单金额旁边**
>
> 访谈的 8 位顾客中，有 5 位到付款时才知道运费。要提前估算运费，得知道整笔订单的金额，而商品详情页上只有单件商品的价格。
>
> Claude 建议在购物车里显示。我选了订单金额旁边的位置。至于用哪个地址来计算，还没定。

把记录存入 Crowdians 仓库后，你可以自己翻阅，也可以让 Codex 在开发移动端结账页面前查找当时的理由。

<a name="web"></a>

## 直接在浏览器中试用，无需安装

1. [登录或注册](https://crowdians.com/login)，然后[创建私人仓库](https://crowdians.com/repositories?create=repository)来存放笔记。你可以稍后再连接 AI。
2. [新建文档](https://crowdians.com/repositories?create=document)，标题写 **第一堂陶艺课只招四个人**，正文写“只有四台拉坯机，招六个人就得有两个人等着。”自己写的文档可以直接保存，无需经过收件箱。
3. [搜索“拉坯机”](https://crowdians.com/search?q=%E6%8B%89%E5%9D%AF%E6%9C%BA)。即使忘了标题，只要还记得原因，也能找到当初的决定。

<a name="mcp"></a>

## 在不同的 AI 应用中使用同一份记录

按[应用连接指南](https://crowdians.com/en/docs/mcp)操作。如果应用要求填写远程 MCP 服务器地址，请使用以下 URL。

```text
https://mcp.crowdians.com/mcp
```

1. 登录 Crowdians，新建仓库或选择已有仓库。记录时需要 **Submit drafts** 权限，搜索时需要 **Read documents** 权限。
2. 告诉 AI：“运费要根据订单金额来算，所以我们决定在购物车里显示。请把这个决定记到 Crowdians。”
3. 在收件箱中[查看草稿](https://crowdians.com/en/docs/review)，按需修改，确认后添加为文档。
4. 在连接了同一仓库的新对话中问：“帮我去 Crowdians 查一下，当时为什么决定在购物车里显示运费？”

<details>
<summary>安装 Codex 或 Antigravity 插件</summary>

**[Codex](../../plugins/crowdians/README.md)**

```sh
codex plugin marketplace add Crowdians/crowdians-oss
codex plugin add crowdians@crowdians
```

重启 Codex，按提示登录 Crowdians。

**[Antigravity](../../antigravity/crowdians/README.md)**

克隆此仓库后，在仓库根目录执行以下命令。

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

两个插件都连接到 Crowdians 托管服务。如果已手动添加同一个 MCP 服务器，请只保留一个连接。

</details>

<details>
<summary>查看收件箱、搜索结果和本地 CLI</summary>

网页截图使用韩语界面，内容均为示例数据。

<p align="center">
  <a href="../../docs/images/cr_review.jpg"><img src="../../docs/images/cr_review.jpg" width="48%" alt="核对有关付款方式的草稿"></a>
  <a href="../../docs/images/cr_search.jpg"><img src="../../docs/images/cr_search.jpg" width="48%" alt="搜索与运费相关的文档"></a>
</p>
<p align="center">
  <a href="../../docs/images/crowdians-cli.png"><img src="../../docs/images/crowdians-cli.png" width="78%" alt="在终端中搜索并读取本地 Markdown 草稿"></a>
</p>

</details>

<a name="local"></a>

## 无需账号，在本地试一试

准备好 **Node.js 22.24.0 或更高版本**，在空文件夹里运行以下命令。这个示例不会启用自动记录。

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
echo "计算运费需要知道订单金额。" | crowdians save "在购物车里显示运费"
crowdians find "运费"
```

结果中会显示 **在购物车里显示运费**。把结果里的 ID 填入 `crowdians show <ID>` 就能读取正文。

想让编程助手代写下一份草稿？为 Claude Code、Codex 或 Antigravity [配置项目钩子](https://crowdians.com/en/docs/cli)，也可以[连接本地 MCP](../../apps/mcp/LOCAL.md)。

## 记录保存在哪里？

Crowdians 不会自动上传整段对话。为了推荐文档类型，已提交草稿的标题和正文可能会通过 OpenRouter 发送给外部模型。[了解会发送哪些数据](https://crowdians.com/en/docs/privacy)。

- **本地草稿** CLI 将 Markdown 正文保存在 `.crowdians/drafts/`，将标题、修订历史和提交状态保存在 `.crowdians/state.json`。
- **通过 CLI 提交** [登录并连接仓库](../../apps/cli/README.md#accounts-and-repositories)后，`crowdians submit <ID>` 会将所选草稿、尚未提交的修订、链接以及关联的 Git 提交信息发送到收件箱。
- **远程 MCP** 应用将草稿正文、搜索词等工具输入发送给 Crowdians。草稿直接进入收件箱，由你决定哪些内容成为可搜索的文档。

## 参与贡献

哪个步骤让你困惑？欢迎[提交 Issue](https://github.com/Crowdians/crowdians-oss/issues)，说明使用的应用、预期结果和实际情况。请勿附上对话原文或凭据。安全问题请[私下报告](../../SECURITY.md)。

欢迎提交改进代码或翻译的拉取请求，请简单说明你如何验证了修改。

在仓库根目录执行 `node apps/cli/cli.mjs --help` 查看命令，或按照[开发指南](../../DEVELOPMENT.md)搭建环境。

| 组件 | 从这里读代码 |
| --- | --- |
| [CLI](../../apps/cli/README.md) | [助手钩子](../../apps/cli/agents.mjs) · [Markdown 文件管理](../../apps/cli/draft-files.mjs) · [记录测试](../../apps/cli/test/recording.test.mjs) |
| [MCP](../../apps/mcp/README.md) | [项目边界检查](../../apps/mcp/local.mjs) · [远程工具](../../apps/mcp/server.mjs) |
| Web · Next.js | [收件箱的工作方式](../../apps/web/src/features/review) |
| [API](../../apps/api/README.md) · FastAPI | [并发更新同意设置](../../apps/api/src/crowdians_api/presentation/analytics.py) · [用量统计](../../apps/api/src/crowdians_api/infrastructure/analytics.py) · [边界测试](../../apps/api/tests/test_plan_trial.py) |

<details>
<summary>公开源码包含什么？</summary>

公开版本不包含生产环境配置、账号、凭据或用户数据。图片使用替代素材，字体采用系统字体，服务条款和隐私政策仅作示例。

CLI 和连接示例默认使用 Crowdians 托管服务。自行部署前，请核对服务器地址和权限，替换服务条款、隐私政策及运营者信息。

</details>

## 许可证

- [AGPL-3.0-only](../../LICENSES/AGPL-3.0-only.txt) · 网页、API、文档和下列例外之外的其他自有文件。
- [Apache-2.0](../../LICENSES/Apache-2.0.txt) · CLI、MCP、插件、Antigravity 及插件市场配置。

请参阅[按路径划分的许可范围](../../LICENSE)和[第三方声明](../../THIRD_PARTY.md)。Crowdians 保留名称和标志的相关权利。
