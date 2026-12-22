# SideRead

[繁體中文](README.md)

SideRead is a Zotero plugin for reading papers in another language. It shows a full translation beside the PDF, paragraph by paragraph, and lets you take notes as you read. Notes are native Zotero annotations, so they stay if you remove the plugin.

Translation runs through **Claude Code** or **Codex (ChatGPT)** on your own computer, with your own account. SideRead has no server and is free.

### [⬇ Download the plugin](../../releases/latest)

Under Assets, choose `sideread-<version>.xpi`, then follow [Install](#install). You do not need the source code.

![SideRead in Zotero: the PDF on the left, translated paragraphs on the right, one with a highlight and a note](docs/screenshot.png)

*Illustration. The sample article and its translation were written for this page and are not actual translation output.*

- **Paragraph by paragraph**: starts at the page you are reading.
- **Side by side**: click a translation to jump to the source. Scroll the PDF and the translation follows.
- **Highlights and notes**: made on the translation, marked in the PDF.
- **Export**: your notes or the full bilingual text, as a Zotero note.
- **Glossary**: fix how terms are translated.
- **Cache**: finished paragraphs are not translated again.

It translates into Traditional Chinese, Simplified Chinese, English, Japanese and Korean. The interface is in Chinese and English.

## Requirements

- Zotero 9.0 or 10.0
- Claude Code or the Codex CLI, installed and signed in

| | Claude Code | Codex (ChatGPT) |
|---|---|---|
| Account | A Claude account that can use Claude Code, or an Anthropic API key | A ChatGPT account, or an OpenAI API key |
| Install | [Official guide](https://code.claude.com/docs) | [Official guide](https://developers.openai.com/codex/quickstart) |
| Sign in | Run `claude` in a terminal | Run `codex login` in a terminal |
| Display | Text appears as it is written | Paragraphs appear one batch at a time |
| Text is sent to | Anthropic | OpenAI |

The ChatGPT or Claude desktop app alone may not be enough. The `codex` or `claude` command must work in a terminal.

## Install

1. On the [latest release page](../../releases/latest), download `sideread-<version>.xpi` under Assets. The `Source code` files cannot be installed. In Firefox, right-click and choose Save Link As.
2. In Zotero, open Tools → Plugins, click the gear, and choose Install Plugin From File.
3. Open the SideRead page in Zotero settings, choose an engine, and click Test connection.

Versions installed from Releases are updated by Zotero automatically. See the [changelog](CHANGELOG.md) (in Chinese).

## Use

1. Open a PDF in Zotero.
2. Click the two-column icon at the right of the reader toolbar, left of "Aa". **It only appears while a PDF is open.**
3. The panel opens and starts translating. You can pause and resume at any time.

Hover over a paragraph to highlight it, add a note, copy the translation or translate it again.

## How translation works

1. SideRead reads the text from Zotero's PDF reader, joins paragraphs split across columns and pages, and skips headers, footers, formulas, code and references.
2. It passes a few consecutive paragraphs at a time to the command-line program you chose, with the paper title, your glossary and the end of the preceding paragraph.
3. Each translation is matched to its paragraph by number, shown in the panel, and cached on your computer.

SideRead runs `claude -p` or `codex exec` for you, as you could in a terminal. Those programs handle sign-in themselves. SideRead never reads or stores your passwords, keys or tokens.

## Privacy, usage and safety

- **Paper text leaves your computer.** It goes to Anthropic or OpenAI under your terms with that company. Check first for unpublished or confidential manuscripts.
- **Translation uses your own account's allowance.** One paper takes several requests. At a limit, SideRead pauses and keeps what is finished.
- Papers are treated as untrusted input. Claude Code runs with all tools, MCP servers and user settings off. Codex runs with command execution, web search, plugins and user configuration off, in a read-only sandbox.
- Translations are cached in `sideread/cache` in the Zotero data folder and are not synced.

Machine translation can be wrong. Check the source before you quote or rely on it.

## Limits

- PDFs need a text layer. Scans need OCR first. EPUB files and web snapshots are not supported.
- Text inside figures, formulas and code is not translated. References are skipped unless you turn them on.
- In Zotero 10 Reading Mode, the translation follows page by page.

## Development

Needs Node 22.2 or later and no other dependencies. Run `npm test` and `npm run build`. The plugin is written to `dist/`. Pushing a tag that matches the version, such as `v0.2.1`, builds and publishes a release.

## Author and license

Frank, Y.-C. Chen. [MIT License](LICENSE).

SideRead is an independent open-source project. It is not affiliated with or endorsed by Zotero, Anthropic or OpenAI. Product names belong to their owners. You install Claude Code or Codex yourself and are responsible for following their terms.
