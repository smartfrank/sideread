/* global Zotero, document */
(function () {
	const TEXT = {
		zh: {
			engine: '翻譯引擎',
			codexModelHint: '留空會使用 Codex 的預設模型。',
			codexPath: 'Codex 程式位置',
			codexPathHint: '留空會自動尋找。找不到時，在終端機執行 where codex（Windows）或 which codex（macOS、Linux），把結果貼到這裡。',
			claudePath: 'Claude Code 程式位置',
			claudePathHint: '留空會自動尋找。找不到時，在終端機執行 where claude（Windows）或 which claude（macOS、Linux），把結果貼到這裡。',
			test: '測試連線', model: '模型', targetLang: '翻譯成',
			glossary: '術語表', glossaryHint: '一行一個，格式為「原文 = 譯法」。只影響之後翻譯的段落。',
			autoStart: '打開面板後自動開始翻譯', translateReferences: '也翻譯參考文獻',
			privacyClaude: '翻譯時，論文文字會透過你電腦上的 Claude Code 傳送給 Anthropic，並計入你自己的 Claude 用量。',
			privacyCodex: '翻譯時，論文文字會透過你電腦上的 Codex 傳送給 OpenAI，並計入你自己的 ChatGPT 或 API 用量。'
		},
		en: {
			engine: 'Translation engine',
			codexModelHint: 'Leave empty to use the default model of Codex.',
			codexPath: 'Codex location',
			codexPathHint: 'Leave empty to find it automatically. Otherwise run where codex (Windows) or which codex (macOS, Linux) in a terminal and paste the result here.',
			claudePath: 'Claude Code location',
			claudePathHint: 'Leave empty to find it automatically. Otherwise run where claude (Windows) or which claude (macOS, Linux) in a terminal and paste the result here.',
			test: 'Test connection', model: 'Model', targetLang: 'Translate into',
			glossary: 'Glossary', glossaryHint: 'One per line, as "term = translation". Applies to paragraphs translated from now on.',
			autoStart: 'Start translating when the panel opens', translateReferences: 'Also translate references',
			privacyClaude: 'Paper text is sent to Anthropic through Claude Code on your computer and counts toward your own Claude usage.',
			privacyCodex: 'Paper text is sent to OpenAI through Codex on your computer and counts toward your own ChatGPT or API usage.'
		}
	};
	// Zotero runs this script before it inserts the pane, then sends the pane a load event
	document.addEventListener('load', function onLoad(event) {
		if (event.target.id !== 'sideread-prefs') return;
		document.removeEventListener('load', onLoad, true);
		init();
	}, true);

	function init() {
		let strings = String(Zotero.locale).startsWith('zh') ? TEXT.zh : TEXT.en;
		for (let el of document.querySelectorAll('#sideread-prefs [data-sr]')) el.textContent = strings[el.dataset.sr];

		let button = document.getElementById('sideread-test');
		let result = document.getElementById('sideread-test-result');
		let showEngine = (id) => {
			for (let el of document.querySelectorAll('#sideread-prefs [data-engine]')) {
				el.style.display = el.dataset.engine === id ? '' : 'none';
			}
			result.textContent = '';
		};
		showEngine(Zotero.SideRead.engine.current().id);
		document.getElementById('sideread-engine').addEventListener('change', e => showEngine(e.target.value));
		button.addEventListener('click', async () => {
			let { t } = Zotero.SideRead.i18n;
			button.disabled = true;
			result.textContent = t('testing');
			try {
				result.textContent = t('testOK', await Zotero.SideRead.main.testConnection());
			}
			catch (e) {
				result.textContent = Zotero.SideRead.main.errorText(e);
			}
			button.disabled = false;
		});
	}
})();
