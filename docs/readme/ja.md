<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="ko.md">한국어</a> ·
  <strong>日本語</strong> ·
  <a href="zh-CN.md">简体中文</a> ·
  <a href="zh-TW.md">繁體中文</a> ·
  <a href="es.md">Español</a> ·
  <a href="pt-BR.md">Português (Brasil)</a> ·
  <a href="fr.md">Français</a>
</p>

<h1 align="center">
  <a href="https://crowdians.com/landing/en"><img src="../../docs/images/crowdians.svg" alt="Crowdians" width="100%"></a>
</h1>

<p align="center">
  <strong>いくつもの AI、ひとつの記憶。</strong><br>
  AI と一緒に決めたことと、その理由を自分の言葉で残せる非公開の作業日誌です。
</p>

<p align="center">
  <strong><a href="#web">ウェブで始める</a></strong> ·
  <a href="https://crowdians.com/landing/en">デモ（英語）</a> ·
  <a href="#mcp">AI アプリを接続</a> ·
  <a href="#local">CLI を試す</a> ·
  <a href="https://crowdians.com/en/docs">ガイド（英語）</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/images/crowdians-demo-en.png">
    <img src="../../docs/images/crowdians-demo-en.gif" alt="Claude Code が送った下書きを Crowdians で確認して登録。「送料」で検索して記録を開き、カートを選んだ理由を Codex に聞きます。" width="100%">
  </picture>
  <br><sub>サンプルデータを使った英語のデモ（20秒） · <a href="#example">記録を日本語で読む</a></sub>
</p>

## Crowdians とは？

Claude と方針を決め、Codex に実装を任せたときも、判断の理由と実際の変更をプロジェクトごとにまとめて読み返せます。

自分で書くことも、接続した AI に下書きを頼むこともできます。受信箱からどれを残すか、各 AI にどのリポジトリの閲覧を許可するかは自分で決めます。

- **機能を企画するとき**　採用しなかった案とその理由も残しておきます。
- **不具合の調査を再開するとき**　AI が修正・確認した範囲と、まだ確認が必要な部分を見分けられます。
- **判断を見直すとき**　根拠となる文書が更新されても、[当時参照した版](https://crowdians.com/en/docs/features/links)を開けます。

<a name="example"></a>

### 送料をカートに表示することにしたのは、なぜだっけ？

送料の表示場所はコードを見ればわかります。商品詳細ページを候補から外した理由は、先週の記録に残っています。

> **注文金額の横に送料の目安を表示することにした**
>
> 話を聞いた8人のうち5人は、決済画面まで送料がわからなかった。送料の目安を出すには注文全体の金額が必要だけど、商品詳細ページでわかるのはその商品単体の価格だけだ。
>
> カートで表示しようと提案したのは Claude。表示位置は自分で注文金額の横に決めた。どの住所を使って計算するかは、まだ決めていない。

Crowdians のリポジトリに登録しておけば、自分で読み返せます。モバイル版の決済画面を作るときに、Codex に理由を探してもらうこともできます。

<a name="web"></a>

## インストールせずにブラウザで試す

1. [ログインまたは新規登録](https://crowdians.com/login)をして、記録用の[非公開リポジトリを作成](https://crowdians.com/repositories?create=repository)します。AI の接続はあとでもかまいません。
2. [新しい文書](https://crowdians.com/repositories?create=document)のタイトルを **初回の陶芸教室は定員を4人にした** とし、本文に「ろくろは4台。6人だと2人が待つことになる」と書いて登録します。自分で書いた文書は受信箱を経由せずに保存されます。
3. [「ろくろ」で検索します](https://crowdians.com/search?q=%E3%82%8D%E3%81%8F%E3%82%8D)。タイトルを忘れても、判断の理由から記録を探せます。

<a name="mcp"></a>

## 複数の AI アプリから同じ記録を使う

[アプリ別の接続ガイド](https://crowdians.com/en/docs/mcp)に従ってください。リモート MCP サーバーの URL を求められたら、次のアドレスを入力します。

```text
https://mcp.crowdians.com/mcp
```

1. Crowdians にログインし、リポジトリを作成するか既存のものを選びます。記録には **Submit drafts**、検索には **Read documents** の権限が必要です。
2. AI に「送料の計算には注文金額が必要だから、カートに表示することにしたよ。Crowdians に記録して」と伝えます。
3. 受信箱で[下書きを確認](https://crowdians.com/en/docs/review)し、必要に応じて編集してドキュメントとして登録します。
4. 同じリポジトリに接続した新しいチャットで「送料をカートに表示することにした理由を Crowdians で調べて」と聞いてみてください。

<details>
<summary>Codex または Antigravity のプラグインをインストールする</summary>

**[Codex](../../plugins/crowdians/README.md)**

```sh
codex plugin marketplace add Crowdians/crowdians-oss
codex plugin add crowdians@crowdians
```

Codex を再起動し、案内に従って Crowdians にログインします。

**[Antigravity](../../antigravity/crowdians/README.md)**

このリポジトリをクローンし、ルートで実行します。

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

どちらのプラグインも Crowdians のリモートサーバーに接続します。同じ MCP サーバーを手動で追加している場合は、接続を 1 つだけ残してください。

</details>

<details>
<summary>受信箱、検索結果、ローカル CLI の画面を見る</summary>

ウェブの画面は韓国語版です。表示データはサンプルです。

<p align="center">
  <a href="../../docs/images/cr_review.jpg"><img src="../../docs/images/cr_review.jpg" width="48%" alt="支払い方法に関する下書きを確認する画面"></a>
  <a href="../../docs/images/cr_search.jpg"><img src="../../docs/images/cr_search.jpg" width="48%" alt="送料についてのドキュメントの検索結果"></a>
</p>
<p align="center">
  <a href="../../docs/images/crowdians-cli.png"><img src="../../docs/images/crowdians-cli.png" width="78%" alt="ターミナルでローカルの Markdown を検索して読む様子"></a>
</p>

</details>

<a name="local"></a>

## アカウントなしでローカルで試す

**Node.js 22.24.0 以降**を用意し、空のフォルダで次のコマンドを実行します。この例では自動記録は有効になりません。

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
echo "送料の計算には注文金額が必要だ。" | crowdians save "送料をカートに表示することにした"
crowdians find "送料"
```

検索結果に **送料をカートに表示することにした** と表示されます。結果の ID を使って `crowdians show <ID>` を実行すると本文を読めます。

次の下書きを AI に任せるには、Claude Code、Codex、Antigravity のいずれかで[プロジェクトのフックを設定](https://crowdians.com/en/docs/cli)します。[ローカル MCP の接続方法](../../apps/mcp/LOCAL.md)もあります。

## 記録の保存先

Crowdians が会話の全文を自動でアップロードすることはありません。文書の種類を提案するため、提出した下書きのタイトルと本文が OpenRouter 経由で外部モデルに送られる場合があります。[送信される情報を確認する](https://crowdians.com/en/docs/privacy)。

- **ローカルの下書き** 本文は `.crowdians/drafts/` に Markdown で、タイトル、変更履歴、送信状況は `.crowdians/state.json` に保存されます。
- **CLI からの送信** [ログインしてリポジトリを接続](../../apps/cli/README.md#accounts-and-repositories)したあと、`crowdians submit <ID>` で選んだ下書き、未送信の変更履歴、リンク、関連するコミットの参照情報を受信箱に送ります。
- **リモート MCP** アプリは下書きの本文や検索語など、ツールへの入力を Crowdians に送ります。下書きは直接受信箱に届きます。どれを検索可能なドキュメントとして登録するかは自分で決めます。

## 開発に参加する

手順で迷ったら、利用したアプリ、期待した動作、実際の動作を [Issue](https://github.com/Crowdians/crowdians-oss/issues) で教えてください。会話の原文や認証情報は載せず、セキュリティ上の問題は[非公開で報告](../../SECURITY.md)してください。

コードや翻訳の変更は、確認方法を添えてプルリクエストでお送りください。

リポジトリのルートで `node apps/cli/cli.mjs --help` を実行するか、[開発環境の設定](../../DEVELOPMENT.md)を参照してください。

| コンポーネント | コードを読む入口 |
| --- | --- |
| [CLI](../../apps/cli/README.md) | [フック](../../apps/cli/agents.mjs) · [Markdown 管理](../../apps/cli/draft-files.mjs) · [記録のテスト](../../apps/cli/test/recording.test.mjs) |
| [MCP](../../apps/mcp/README.md) | [プロジェクトの範囲](../../apps/mcp/local.mjs) · [リモートツール](../../apps/mcp/server.mjs) |
| Web · Next.js | [受信箱の仕組み](../../apps/web/src/features/review) |
| [API](../../apps/api/README.md) · FastAPI | [同意設定の同時更新](../../apps/api/src/crowdians_api/presentation/analytics.py) · [使用量の集計](../../apps/api/src/crowdians_api/infrastructure/analytics.py) · [境界値テスト](../../apps/api/tests/test_plan_trial.py) |

<details>
<summary>公開ソースに含まれるもの</summary>

本番の設定、アカウント、認証情報、ユーザーデータは含みません。公開版では代替画像、システムフォント、サンプルの規約とプライバシーポリシーを使用します。

CLI と接続例は初期設定で Crowdians のホスト型サービスに接続します。独自に運用する場合は、接続先と権限を確認し、規約、プライバシーポリシー、運営者情報を差し替えてください。

</details>

## ライセンス

- [AGPL-3.0-only](../../LICENSES/AGPL-3.0-only.txt) · ウェブ、API、ドキュメント、および以下の例外を除く自社作成のファイル。
- [Apache-2.0](../../LICENSES/Apache-2.0.txt) · CLI、MCP、プラグイン、Antigravity、マーケットプレイスの設定。

[パスごとの適用範囲](../../LICENSE)と[第三者の著作物に関する表示](../../THIRD_PARTY.md)をご覧ください。Crowdians の名称とロゴの使用権は含まれません。
