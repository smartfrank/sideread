# SideRead 對照讀

[English](README.en.md)

在 Zotero 裡讀外文論文時，SideRead 會在 PDF 旁邊逐段顯示全文翻譯，並讓你邊讀邊做筆記。筆記存成 Zotero 原生註解，移除外掛後仍然保留。

翻譯由你電腦上的 **Claude Code** 或 **Codex（ChatGPT）** 執行，使用你自己的帳號。SideRead 本身沒有伺服器，也不收費。

### [⬇ 下載安裝檔](../../releases/latest)

在下載頁的 Assets 選 `sideread-版本號.xpi`，再依照[安裝步驟](#安裝)加入 Zotero。不需要下載原始碼。

![Zotero 中的 SideRead：左邊是 PDF，右邊是逐段譯文，其中一段有重點和筆記](docs/screenshot.png)

*示意畫面。範例文章和譯文為說明用途撰寫，不是實際的翻譯輸出。*

- **逐段翻譯**：從你正在看的那一頁開始翻，不必等整篇跑完。
- **對照閱讀**：點譯文，PDF 跳到原文；捲動 PDF，譯文跟著移動。
- **畫重點與筆記**：直接對著譯文做，原文會同步標示。
- **匯出**：把筆記或整篇對照匯出成 Zotero 筆記。
- **術語表**：指定專有名詞的譯法，全文一致。
- **自動保存**：翻過的段落不會重翻。

可翻譯成繁體中文、簡體中文、英文、日文和韓文。介面有中文和英文。

## 需求

- Zotero 9.0 或 10.0
- Claude Code 或 Codex CLI，擇一安裝並登入

| | Claude Code | Codex（ChatGPT） |
|---|---|---|
| 帳號 | 可使用 Claude Code 的 Claude 帳號，或 Anthropic API 金鑰 | ChatGPT 帳號，或 OpenAI API 金鑰 |
| 安裝 | [官方說明](https://code.claude.com/docs) | [官方說明](https://developers.openai.com/codex/quickstart) |
| 登入 | 在終端機執行 `claude` | 在終端機執行 `codex login` |
| 譯文顯示 | 邊翻邊出現 | 一次出現一批段落 |
| 文字傳送給 | Anthropic | OpenAI |

只安裝 ChatGPT 或 Claude 的桌面應用程式不一定夠，SideRead 需要能在終端機執行 `codex` 或 `claude` 指令。

## 安裝

1. 到[最新版下載頁](../../releases/latest)，在 Assets 下載 `sideread-版本號.xpi`。`Source code` 是原始碼，不能安裝。用 Firefox 下載時，請按右鍵選「另存連結」。
2. 在 Zotero 開啟「工具 → 外掛」，按齒輪，選「從檔案安裝外掛」。
3. 開啟 Zotero 設定的 SideRead 頁，選擇翻譯引擎，按「測試連線」。

從 Releases 安裝的版本，之後會由 Zotero 自動更新。各版本的變更見 [CHANGELOG](CHANGELOG.md)。

## 使用

1. 在 Zotero 裡開啟一份 PDF。
2. 按閱讀器工具列右側的雙欄圖示。它在「Aa」的左邊，**只有開啟 PDF 時才會出現**。
3. 右側面板會開始翻譯。可以隨時暫停，之後再繼續。

把游標移到段落上，會出現「畫重點」「筆記」「複製譯文」「重新翻譯」。「匯出筆記」只包含畫過重點的段落，「匯出全文對照」包含整篇。

## 翻譯如何運作

```
PDF ──► SideRead 切出段落 ──► 你電腦上的 claude 或 codex ──► Anthropic 或 OpenAI
                                                                    │
        右側面板 ◄── 存進本機快取 ◄── 依編號對回每一段 ◄────────────┘
```

1. SideRead 從 Zotero 的 PDF 閱讀器取得文字，合併跨欄和跨頁的段落，略過頁首、頁尾、公式、程式碼和參考文獻。
2. 每次把幾個連續段落，連同論文標題、術語表和前一段的結尾，交給你選的命令列程式。預設同時進行兩批。
3. 譯文依編號對回原文段落，顯示在面板上，並存進本機快取。

SideRead 只是代你執行 `claude -p` 或 `codex exec`，和你自己在終端機執行一樣。登入由這兩個程式各自處理，SideRead 不會讀取或儲存你的密碼、金鑰或登入憑證。

切換引擎後，已翻好的段落會保留。想用新引擎重翻，請在該段按「重新翻譯」。

### 設定

| 設定 | 說明 |
|---|---|
| 翻譯引擎 | Claude Code 或 ChatGPT（Codex） |
| 模型 | Claude Code 可選 Haiku、Sonnet、Opus，預設 Sonnet。Codex 可自行填模型名稱，留空則用它的預設模型 |
| 程式位置 | 通常留空即可，SideRead 會自動尋找 |
| 術語表 | 一行一個，格式為 `trace tree = 軌跡樹` |

## 隱私、用量與安全

- **論文文字會離開你的電腦**，傳送給 Anthropic 或 OpenAI，並適用你與該公司之間的條款。未發表、審查中或有保密義務的稿件，請先確認可以這樣處理。
- **翻譯會消耗你自己帳號的用量**。一篇論文會分成多次請求。達到上限時會暫停，已翻好的段落都會保留。
- 論文內容視為不可信的資料。執行 Claude Code 時會關閉所有工具、MCP 伺服器和使用者設定；執行 Codex 時會關閉命令執行、網頁搜尋、外掛和使用者設定，並使用唯讀沙箱。
- 譯文快取在 Zotero 資料目錄的 `sideread/cache`，不會同步到其他電腦。

機器翻譯可能出錯。引用或下結論之前，請回頭核對原文。

## 限制

- 只支援有文字層的 PDF。掃描檔要先做 OCR，EPUB 和網頁快照不支援。
- 圖內文字、公式和程式碼不翻譯。參考文獻預設不翻譯，可在設定中開啟。
- 在 Zotero 10 的閱讀模式中，譯文以「頁」為單位跟隨捲動。

## 疑難排解

| 狀況 | 處理方式 |
|---|---|
| 裝完看不到任何功能 | 圖示只在 Zotero 內建閱讀器開啟 PDF 時出現。若 PDF 由其他程式開啟，請到 Zotero「設定 → 一般」修改 |
| 找不到 Claude Code 或 Codex | 在終端機執行 `where claude` 或 `where codex`（macOS、Linux 用 `which`），把路徑貼到設定的「程式位置」 |
| 顯示還沒有登入 | 在終端機執行 `claude` 或 `codex login`，完成後再試 |
| 顯示版本太舊 | 更新 Codex CLI |
| 沒有可讀取的文字 | PDF 是掃描檔，請先做 OCR |

## 開發

需要 Node 22.2 以上，沒有其他相依套件。

```
npm test
npm run build
```

建置結果在 `dist/`。發佈新版時，更新 `addon/manifest.json` 和 `package.json` 的版本號與 `CHANGELOG.md`，再推送同版本的標籤（例如 `v0.2.1`），GitHub Actions 會測試、打包並建立 Release。

原始碼在 `addon/content/`：

| 檔案 | 內容 |
|---|---|
| `segments.js` | 把 PDF 字元資料整理成段落（純函式） |
| `protocol.js` | 提示詞、輸出解析、批次排程（純函式） |
| `engine.js` | 尋找並執行命令列程式，各引擎共用 |
| `claude.js`、`codex.js` | 各引擎的參數與輸出格式。新增引擎時比照這兩個檔案 |
| `store.js` | 譯文快取 |
| `notes.js` | 註解與筆記匯出 |
| `panel.js` | 側邊面板 |
| `main.js` | 工具列按鈕、設定頁、啟動與關閉 |

段落擷取與捲動同步使用了 Zotero 閱讀器的內部介面（`_internalReader`、`getPageData`）。支援新的 Zotero 版本前，要先檢查這兩處，再調整 `addon/manifest.json` 的 `strict_max_version`。

## 作者與授權

Frank, Y.-C. Chen。以 [MIT License](LICENSE) 授權。

SideRead 是獨立的開源專案，與 Zotero、Anthropic、OpenAI 沒有隸屬或合作關係，也未獲其背書。各產品名稱屬於其所有者。使用者須自行安裝 Claude Code 或 Codex，並遵守其服務條款。
