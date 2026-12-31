<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="ko.md">한국어</a> ·
  <a href="ja.md">日本語</a> ·
  <a href="zh-CN.md">简体中文</a> ·
  <strong>繁體中文</strong> ·
  <a href="es.md">Español</a> ·
  <a href="pt-BR.md">Português (Brasil)</a> ·
  <a href="fr.md">Français</a>
</p>

<h1 align="center">
  <a href="https://crowdians.com/landing/en"><img src="../../docs/images/crowdians.svg" alt="Crowdians" width="100%"></a>
</h1>

<p align="center">
  <strong>多個 AI，一份共同的記憶。</strong><br>
  用自己的話，記下和 AI 一起做的決定，以及當初這麼選的理由。
</p>

<p align="center">
  <strong><a href="#web">從網頁版開始</a></strong> ·
  <a href="https://crowdians.com/landing/en">示範（英文）</a> ·
  <a href="#mcp">連接 AI 應用程式</a> ·
  <a href="#local">試用 CLI</a> ·
  <a href="https://crowdians.com/en/docs">指南（英文）</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/images/crowdians-demo-en.png">
    <img src="../../docs/images/crowdians-demo-en.gif" alt="在 Crowdians 審閱並儲存 Claude Code 送來的草稿，搜尋「運費」找到筆記，再問 Codex 當時為什麼選了購物車。" width="100%">
  </picture>
  <br><sub>20 秒英文示範，使用範例資料 · <a href="#example">閱讀中文筆記</a></sub>
</p>

## Crowdians 是什麼？

你和 Claude 討論方向，再請 Codex 實作。過幾天想回頭看為什麼這麼選、AI 實際改了哪些地方，就可以翻閱 Crowdians 裡這個專案的私人工作筆記。

你可以自己寫，也可以請已連接的 AI 擬稿。收件匣裡要保留哪些草稿、每個 AI 可以讀取哪些儲存庫，都由你決定。

- **規劃功能時**，記下捨棄的方案與原因。
- **接手除錯時**，看看 AI 已經修正和測試了什麼，還有哪些地方需要驗證。
- **重新評估決定時**，即使參考文件已經更新，仍可開啟[當初引用的版本](https://crowdians.com/en/docs/features/links)。

<a name="example"></a>

### 當初為什麼決定在購物車顯示運費？

從程式碼可以看出運費顯示在哪裡。翻開上週的筆記，就能想起為什麼沒選商品詳細頁。

> **我決定把預估運費放在訂單金額旁邊**
>
> 訪談的 8 位顧客中，有 5 位直到結帳時才知道運費。要預估運費，得先知道整筆訂單的金額，但商品詳細頁只看得到單件商品的價格。
>
> Claude 建議在購物車顯示運費。我選了訂單金額旁邊的位置。至於要用哪個地址來計算，還沒決定。

將筆記存入 Crowdians 儲存庫後，除了自己回頭查閱，也可以在開發手機版結帳頁面前，請 Codex 找出當時的理由。

<a name="web"></a>

## 免安裝，直接用瀏覽器試試看

1. [登入或註冊](https://crowdians.com/login)後，先[建立私人儲存庫](https://crowdians.com/repositories?create=repository)來存放筆記。之後再連接 AI 就可以了。
2. [新增文件](https://crowdians.com/repositories?create=document)，標題寫 **第一堂陶藝課只收四個人**，內文寫「只有四台拉坯機，收六個人就得有兩個人等。」自己寫的文件可直接儲存，不會經過收件匣。
3. [搜尋「拉坯機」](https://crowdians.com/search?q=%E6%8B%89%E5%9D%AF%E6%A9%9F)。即使忘了標題，只要記得原因，也能找到當初的決定。

<a name="mcp"></a>

## 在不同的 AI 應用程式裡使用同一則筆記

請參考[各應用程式的連線指南](https://crowdians.com/en/docs/mcp)。如果需要遠端 MCP 伺服器網址，請輸入下列 URL。

```text
https://mcp.crowdians.com/mcp
```

1. 登入 Crowdians，建立儲存庫或選取現有的儲存庫。記錄時需要 **Submit drafts** 權限，搜尋時需要 **Read documents** 權限。
2. 告訴 AI：「計算運費需要訂單金額，所以我們決定在購物車顯示。請幫我記到 Crowdians。」
3. 到收件匣[檢閱草稿](https://crowdians.com/en/docs/review)，視需要修改，確認後新增為文件。
4. 在另一個已連接相同儲存庫的對話中問：「請到 Crowdians 查一下，當初為什麼決定在購物車顯示運費？」

<details>
<summary>安裝 Codex 或 Antigravity 外掛程式</summary>

**[Codex](../../plugins/crowdians/README.md)**

```sh
codex plugin marketplace add Crowdians/crowdians-oss
codex plugin add crowdians@crowdians
```

重新啟動 Codex，再依照提示登入 Crowdians。

**[Antigravity](../../antigravity/crowdians/README.md)**

將這個儲存庫複製到本機，然後在根目錄執行下列指令。

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

兩個外掛程式都會連到 Crowdians 託管服務。若已手動加入相同的 MCP 伺服器，請只保留一個連線。

</details>

<details>
<summary>查看收件匣、搜尋結果與本機 CLI 畫面</summary>

網頁截圖使用韓文介面，內容皆為範例資料。

<p align="center">
  <a href="../../docs/images/cr_review.jpg"><img src="../../docs/images/cr_review.jpg" width="48%" alt="檢閱付款方式的草稿"></a>
  <a href="../../docs/images/cr_search.jpg"><img src="../../docs/images/cr_search.jpg" width="48%" alt="搜尋與運費相關的文件"></a>
</p>
<p align="center">
  <a href="../../docs/images/crowdians-cli.png"><img src="../../docs/images/crowdians-cli.png" width="78%" alt="在終端機中尋找並閱讀本機 Markdown 草稿"></a>
</p>

</details>

<a name="local"></a>

## 不需要帳號，先在本機試用

請準備 **Node.js 22.24.0 以上版本**，在空白資料夾中執行下列指令。這個範例不會啟用自動記錄。

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
echo "計算運費需要訂單金額。" | crowdians save "決定在購物車顯示運費"
crowdians find "運費"
```

搜尋結果會出現 **決定在購物車顯示運費**。把結果中的 ID 代入 `crowdians show <ID>` 就能閱讀內文。

希望下次由程式設計助理撰寫草稿嗎？請為 Claude Code、Codex 或 Antigravity [設定專案掛鉤](https://crowdians.com/en/docs/cli)，也可以[連接本機 MCP](../../apps/mcp/LOCAL.md)。

## 筆記會存在哪裡？

Crowdians 不會自動上傳完整對話。為了推薦文件類型，已送出草稿的標題與內文可能會透過 OpenRouter 傳送給外部模型。[了解會傳送哪些資料](https://crowdians.com/en/docs/privacy)。

- **本機草稿** CLI 會將 Markdown 內文儲存在 `.crowdians/drafts/`，將標題、修訂紀錄與送出狀態儲存在 `.crowdians/state.json`。
- **透過 CLI 送出** [登入並連接儲存庫](../../apps/cli/README.md#accounts-and-repositories)後，`crowdians submit <ID>` 會將選定的草稿、尚未送出的修訂紀錄、連結與相關 Git 提交資訊傳送到收件匣。
- **遠端 MCP** 應用程式會將草稿內文、搜尋詞等工具輸入資料傳送給 Crowdians。草稿會直接進入收件匣，哪些內容要成為可搜尋的文件，由你決定。

## 參與貢獻

哪個步驟不清楚？歡迎[開啟 Issue](https://github.com/Crowdians/crowdians-oss/issues)，說明你使用的應用程式、預期結果和實際狀況。請勿附上對話原文或登入憑證。資安問題請[私下通報](../../SECURITY.md)。

歡迎透過 Pull Request 改善程式碼或翻譯，並簡述你如何確認修改結果。

在儲存庫根目錄執行 `node apps/cli/cli.mjs --help` 即可查看指令，或參考[開發指南](../../DEVELOPMENT.md)設定環境。

| 元件 | 從這裡閱讀程式碼 |
| --- | --- |
| [CLI](../../apps/cli/README.md) | [助理掛鉤](../../apps/cli/agents.mjs) · [Markdown 檔案管理](../../apps/cli/draft-files.mjs) · [記錄測試](../../apps/cli/test/recording.test.mjs) |
| [MCP](../../apps/mcp/README.md) | [專案範圍檢查](../../apps/mcp/local.mjs) · [遠端工具](../../apps/mcp/server.mjs) |
| Web · Next.js | [收件匣的運作方式](../../apps/web/src/features/review) |
| [API](../../apps/api/README.md) · FastAPI | [同意設定的並行更新](../../apps/api/src/crowdians_api/presentation/analytics.py) · [用量統計](../../apps/api/src/crowdians_api/infrastructure/analytics.py) · [邊界測試](../../apps/api/tests/test_plan_trial.py) |

<details>
<summary>公開的原始碼包含哪些內容？</summary>

公開版本不包含正式環境設定、帳號、憑證或使用者資料。圖片採用替代素材，字型使用系統字型，服務條款與隱私權政策僅供參考。

CLI 與連線範例預設使用 Crowdians 託管服務。若要自行架設，請先確認伺服器網址與權限，並替換服務條款、隱私權政策和營運者資訊。

</details>

## 授權條款

- [AGPL-3.0-only](../../LICENSES/AGPL-3.0-only.txt) · 網頁、API、文件與下列例外以外的其他自有檔案。
- [Apache-2.0](../../LICENSES/Apache-2.0.txt) · CLI、MCP、外掛程式、Antigravity 與外掛市集設定。

請參閱[各路徑的授權範圍](../../LICENSE)與[第三方聲明](../../THIRD_PARTY.md)。Crowdians 保留名稱與標誌的相關權利。
