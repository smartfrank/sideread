var SideRead = SideRead || {};

SideRead.i18n = (function () {
	const STRINGS = {
		zh: {
			toggle: '全文對照翻譯',
			pause: '暫停', resume: '繼續翻譯', start: '開始翻譯',
			showSource: '顯示原文', follow: '跟隨捲動',
			exportNotes: '匯出筆記', exportAll: '匯出全文對照',
			close: '關閉',
			extracting: '正在讀取文章段落… {0}/{1}',
			progress: '已翻譯 {0} / {1} 段',
			done: '翻譯完成，共 {0} 段',
			paused: '已暫停，{0} / {1} 段',
			noText: '這份 PDF 沒有可讀取的文字。掃描檔需要先做 OCR。',
			garbled: '有 {0} 段的文字編碼無法辨識，已略過。',
			waiting: '等待翻譯', translating: '翻譯中…',
			failed: '這段沒有翻譯成功。', retry: '重試', retranslate: '重新翻譯',
			skipRef: '參考文獻，未翻譯', translateThis: '翻譯這段',
			note: '筆記', notePlaceholder: '寫下你的筆記，會存成 Zotero 註解', highlight: '畫重點', unhighlight: '取消重點',
			copy: '複製譯文', saved: '已儲存', saveFailed: '筆記沒有存成功：{0}',
			readOnly: '這個文獻庫是唯讀的，無法新增註解。',
			confirmRemove: '這段有筆記。取消重點會一併刪除筆記，要繼續嗎？',
			nothingToExport: '還沒有筆記或重點可以匯出。',
			exported: '已在 Zotero 建立筆記',
			noteTitle: '閱讀筆記：{0}', fullTitle: '全文對照：{0}', myNote: '筆記',
			page: '第 {0} 頁',
			errNotFound: '找不到 {0}。請先安裝，或在 Zotero 設定的 SideRead 頁指定程式位置。',
			errAuth: '{0} 還沒有登入。請開啟終端機執行 {1}，完成登入後再試一次。',
			errLimit: '{0} 的用量已達上限。已翻譯的段落都有保存，稍後可以繼續。',
			errOther: '發生錯誤：{0}',
			errEngine: '{0} 回報錯誤：{1}',
			errOutdated: '{0} 的版本太舊，請更新後再試一次。',
			testing: '測試中…', testOK: '連線成功：{0}'
		},
		en: {
			toggle: 'Side-by-side translation',
			pause: 'Pause', resume: 'Resume', start: 'Translate',
			showSource: 'Show source', follow: 'Follow scroll',
			exportNotes: 'Export notes', exportAll: 'Export full translation',
			close: 'Close',
			extracting: 'Reading paragraphs… {0}/{1}',
			progress: '{0} of {1} paragraphs translated',
			done: 'All {0} paragraphs translated',
			paused: 'Paused at {0} of {1} paragraphs',
			noText: 'This PDF has no readable text. Scanned files need OCR first.',
			garbled: '{0} paragraphs have unreadable text encoding and were skipped.',
			waiting: 'Waiting', translating: 'Translating…',
			failed: 'This paragraph was not translated.', retry: 'Retry', retranslate: 'Translate again',
			skipRef: 'Reference, not translated', translateThis: 'Translate this',
			note: 'Note', notePlaceholder: 'Write a note. It is saved as a Zotero annotation', highlight: 'Highlight', unhighlight: 'Remove highlight',
			copy: 'Copy translation', saved: 'Saved', saveFailed: 'The note was not saved: {0}',
			readOnly: 'This library is read-only, so annotations cannot be added.',
			confirmRemove: 'This paragraph has a note. Removing the highlight also deletes the note. Continue?',
			nothingToExport: 'There are no notes or highlights to export yet.',
			exported: 'Note created in Zotero',
			noteTitle: 'Reading notes: {0}', fullTitle: 'Full translation: {0}', myNote: 'Note',
			page: 'p. {0}',
			errNotFound: '{0} was not found. Install it, or set its location in the SideRead page of Zotero settings.',
			errAuth: '{0} is not signed in. Run {1} in a terminal, sign in, then try again.',
			errLimit: 'The usage limit for {0} was reached. Finished paragraphs are saved, and you can resume later.',
			errOther: 'Something went wrong: {0}',
			errEngine: '{0} reported an error: {1}',
			errOutdated: '{0} is too old. Update it and try again.',
			testing: 'Testing…', testOK: 'Connected: {0}'
		}
	};
	return {
		t(key, ...args) {
			let lang = typeof Zotero !== 'undefined' && String(Zotero.locale).startsWith('zh') ? 'zh' : 'en';
			let s = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
			return s.replace(/\{(\d)\}/g, (_, i) => args[i] ?? '');
		},
		STRINGS
	};
})();
