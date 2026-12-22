/* The side panel next to one open PDF reader. */
var SideRead = SideRead || {};

SideRead.panel = (function () {
	const { setTimeout, clearTimeout, setInterval, clearInterval } = ChromeUtils.importESModule('resource://gre/modules/Timer.sys.mjs');
	const HTML = 'http://www.w3.org/1999/xhtml';
	const FIRST_BATCH_CHARS = 1200;
	const BATCH_CHARS = 3500;
	const MIN_WIDTH = 280;
	const t = SideRead.i18n.t;
	const pref = name => Zotero.Prefs.get(`extensions.sideread.${name}`, true);
	const setPref = (name, value) => Zotero.Prefs.set(`extensions.sideread.${name}`, value, true);

	class Panel {
		constructor(reader, onClose) {
			this.reader = reader;
			this.onClose = onClose;
			this.browser = reader._iframe;
			this.host = this.browser.parentElement;
			this.doc = this.browser.ownerDocument;
			this.attachment = Zotero.Items.get(reader.itemID);
			this.lang = pref('targetLang') || 'zh-TW';
			this.segments = [];
			this.byId = new Map();
			this.views = new Map();
			this.pending = new Set();
			this.failed = new Set();
			this.attempts = new Map();
			this.urgent = [];
			this.jobs = new Map(); // job -> ids
			this.paused = true;
			this.started = false;
			this.destroyed = false;
			this._build();
			this._timer = setInterval(() => this._tick(), 400);
		}

		el(tag, className, text) {
			let e = this.doc.createElementNS(HTML, tag);
			if (className) e.className = className;
			if (text !== undefined) e.textContent = text;
			return e;
		}

		button(label, onClick, className = '') {
			let b = this.el('button', `sr-btn ${className}`, label);
			b.type = 'button';
			b.addEventListener('click', (e) => {
				e.stopPropagation();
				onClick(e);
			});
			return b;
		}

		_build() {
			this._hostStyle = this.host.getAttribute('style');
			this.host.style.display = 'flex';
			this.host.style.flexDirection = 'row';
			this.browser.style.minWidth = '0';

			this.splitter = this.el('div', 'sr-splitter');
			this.root = this.el('div', 'sr-panel');
			this.root.style.width = `${Math.max(MIN_WIDTH, pref('panelWidth') || 420)}px`;

			let header = this.el('div', 'sr-header');
			let row = this.el('div', 'sr-row');
			this.status = this.el('span', 'sr-status');
			this.status.setAttribute('role', 'status');
			this.runButton = this.button(t('start'), () => this.paused ? this.resume() : this.pause(), 'sr-primary');
			this.runButton.hidden = true;
			let close = this.button('×', () => this.onClose(), 'sr-close');
			close.title = t('close');
			close.setAttribute('aria-label', t('close'));
			row.append(this.status, this.runButton, close);

			this.progress = this.el('progress', 'sr-progress');
			this.progress.value = 0;

			let tools = this.el('div', 'sr-row sr-tools');
			tools.append(
				this._toggle('showSource', t('showSource'), on => this.list.classList.toggle('sr-show-source', on)),
				this._toggle('follow', t('follow')),
				this.el('span', 'sr-spacer'),
				this.exportButton = this.button(t('exportNotes'), () => this.export(false)),
				this.exportAllButton = this.button(t('exportAll'), () => this.export(true))
			);
			this.message = this.el('div', 'sr-message');
			this.message.hidden = true;
			this.message.setAttribute('role', 'alert');
			header.append(row, this.progress, tools, this.message);

			this.list = this.el('div', 'sr-list');
			this.list.classList.toggle('sr-show-source', !!pref('showSource'));
			this.root.append(header, this.list);
			this.browser.after(this.splitter, this.root);
			this._initSplitter();
			// Zotero's window-level shortcuts must not react to typing in a note
			for (let type of ['keydown', 'keypress', 'keyup']) {
				this.root.addEventListener(type, e => e.stopPropagation());
			}
		}

		_toggle(name, label, onChange) {
			let wrap = this.el('label', 'sr-toggle');
			let box = this.el('input');
			box.type = 'checkbox';
			box.checked = !!pref(name);
			box.addEventListener('change', () => {
				setPref(name, box.checked);
				onChange?.(box.checked);
			});
			wrap.append(box, this.doc.createTextNode(label));
			return wrap;
		}

		_initSplitter() {
			let s = this.splitter;
			s.addEventListener('pointerdown', (e) => {
				s.setPointerCapture(e.pointerId);
				let startX = e.clientX;
				let startWidth = this.root.getBoundingClientRect().width;
				let move = (ev) => {
					let max = this.host.getBoundingClientRect().width - 300;
					let w = Math.round(Math.max(MIN_WIDTH, Math.min(max, startWidth + startX - ev.clientX)));
					this.root.style.width = `${w}px`;
				};
				s.addEventListener('pointermove', move);
				s.addEventListener('lostpointercapture', () => {
					s.removeEventListener('pointermove', move);
					setPref('panelWidth', Math.round(this.root.getBoundingClientRect().width));
				}, { once: true });
				e.preventDefault();
			});
		}

		showMessage(text, { transient = false } = {}) {
			clearTimeout(this._messageTimer);
			this.message.textContent = text || '';
			this.message.hidden = !text;
			if (text && transient) this._messageTimer = setTimeout(() => this.showMessage(''), 5000);
		}

		get view() {
			let internal = this.reader._internalReader;
			return internal._lastView || internal._primaryView;
		}

		async load() {
			await this.reader._initPromise;
			this.store = await SideRead.store.Store.open(this.attachment);
			let pages = await this._readPages();
			if (this.destroyed) return;
			this.pages = pages.map(p => ({ viewBox: p.viewBox }));
			let { segments, garbled } = SideRead.segments.build(pages);
			this.referenceCount = 0;
			if (!pref('translateReferences')) {
				let all = segments.length;
				segments = segments.filter(s => s.kind !== 'reference');
				this.referenceCount = all - segments.length;
			}
			this.segments = segments;
			for (let s of segments) this.byId.set(s.id, s);
			if (!segments.length) {
				this.status.textContent = '';
				this.progress.hidden = true;
				this.exportButton.disabled = this.exportAllButton.disabled = true;
				this.showMessage(garbled ? t('garbled', garbled) : t('noText'));
				return;
			}
			for (let s of segments) {
				this._renderSegment(s);
				let cached = this.store.getTranslation(this.lang, s.hash);
				if (cached) this._setTranslation(s.id, cached, true);
				else this.pending.add(s.id);
			}
			if (this.referenceCount) this.list.append(this.el('div', 'sr-refs', t('skipRef')));
			if (garbled > Math.max(3, segments.length * 0.05)) this.showMessage(t('garbled', garbled));
			this.ready = true;
			this.runButton.hidden = false;
			if (pref('autoStart') && this.pending.size) this.resume();
			else this._updateStatus();
		}

		async _readPages() {
			let view = this.reader._internalReader._primaryView;
			await view.initializedPromise;
			let win = view._iframeWindow;
			let pdf = win.PDFViewerApplication.pdfDocument;
			let count = pdf.numPages;
			let pages = [];
			this.progress.max = count;
			for (let i = 0; i < count; i++) {
				if (this.destroyed) return [];
				let data = await pdf.getPageData(Components.utils.cloneInto({ pageIndex: i }, win));
				// One string crosses the compartment boundary instead of thousands of wrapped objects
				let { chars, viewBox } = JSON.parse(win.JSON.stringify(data));
				pages.push({ chars: chars || [], viewBox });
				this.progress.value = i + 1;
				this.status.textContent = t('extracting', i + 1, count);
			}
			return pages;
		}

		_renderSegment(s) {
			let root = this.el('section', `sr-seg sr-${s.kind}`);
			let source = this.el('div', 'sr-source', s.text);
			let text = this.el('div', 'sr-text sr-waiting', t('waiting'));
			text.tabIndex = 0;
			let go = () => {
				if (this.doc.defaultView.getSelection().isCollapsed) this.goTo(s);
			};
			text.addEventListener('click', go);
			source.addEventListener('click', go);
			text.addEventListener('keydown', (e) => {
				if (e.key === 'Enter') this.goTo(s);
			});
			root.append(source, text);

			let v = { root, source, text };
			if (s.kind !== 'heading') {
				let actions = this.el('div', 'sr-actions');
				v.highlight = this.button(t('highlight'), () => this.toggleHighlight(s));
				v.noteButton = this.button(t('note'), () => this.openNote(s));
				v.redo = this.button(t('retranslate'), () => this.retranslate(s));
				let copy = this.button(t('copy'), () => {
					let text = this.store.getTranslation(this.lang, s.hash);
					if (text) Zotero.Utilities.Internal.copyTextToClipboard(text);
				});
				actions.append(v.highlight, v.noteButton, copy, v.redo);
				root.append(actions);
			}
			this.views.set(s.id, v);
			this.list.append(root);
			this._refreshAnnotation(s);
		}

		_setTranslation(id, text, finished) {
			let v = this.views.get(id);
			v.text.textContent = text;
			v.text.classList.remove('sr-waiting', 'sr-failed');
			v.text.classList.toggle('sr-streaming', !finished);
		}

		_setWaiting(id, label, failed = false) {
			let v = this.views.get(id);
			v.text.textContent = label;
			v.text.classList.remove('sr-streaming');
			v.text.classList.add('sr-waiting');
			v.text.classList.toggle('sr-failed', failed);
			if (failed) {
				v.text.append(' ', this.button(t('retry'), () => this.retranslate(this.byId.get(id))));
			}
		}

		/** An unfinished paragraph waits again, or gets its earlier translation back if it had one. */
		_putBack(id) {
			let cached = this.store.getTranslation(this.lang, this.byId.get(id).hash);
			if (cached) {
				this._setTranslation(id, cached, true);
			}
			else {
				this.pending.add(id);
				this._setWaiting(id, t('waiting'));
			}
		}

		_updateStatus() {
			let total = this.segments.length;
			let inFlight = [...this.jobs.values()].reduce((n, ids) => n + ids.size, 0);
			let finished = total - this.pending.size - inFlight - this.failed.size;
			this.progress.max = total;
			this.progress.value = finished;
			let left = this.pending.size + inFlight;
			this.runButton.hidden = !left;
			this.progress.hidden = !left;
			this.runButton.textContent = this.paused ? t(this.started || finished ? 'resume' : 'start') : t('pause');
			this.status.textContent = !left && !this.failed.size
				? t('done', total)
				: t(left && this.paused && this.started ? 'paused' : 'progress', finished, total);
		}

		resume() {
			this.paused = false;
			this.started = true;
			this.showMessage('');
			this._pump();
		}

		pause() {
			this.paused = true;
			for (let [job, ids] of this.jobs) {
				job.cancel();
				for (let id of ids) this._putBack(id);
			}
			this.jobs.clear();
			this._updateStatus();
		}

		retranslate(s) {
			if (!this.ready || this.urgent.includes(s.id) || [...this.jobs.values()].some(ids => ids.has(s.id))) return;
			this.pending.delete(s.id);
			this.failed.delete(s.id);
			this.attempts.delete(s.id);
			this.urgent.push(s.id);
			this._setWaiting(s.id, t('translating'));
			this.showMessage('');
			this._pump();
		}

		_pump() {
			if (this.destroyed) return;
			let limit = Math.max(1, Math.min(4, pref('concurrency') || 2));
			while (this.jobs.size < limit) {
				let batch;
				if (this.urgent.length) {
					batch = [this.byId.get(this.urgent.shift())];
				}
				else if (!this.paused) {
					let size = this.firstDone ? BATCH_CHARS : FIRST_BATCH_CHARS;
					batch = SideRead.protocol.nextBatch(this.segments, this.pending, this._pdfPosition()?.pageIndex ?? 0, size);
				}
				if (!batch?.length) break;
				this._run(batch);
			}
			if (!this.jobs.size && !this.pending.size) this.paused = true;
			this._updateStatus();
		}

		async _run(batch) {
			let ids = new Set(batch.map(s => s.id));
			for (let id of ids) {
				this.pending.delete(id);
				this._setWaiting(id, t('translating'));
			}
			let before = this.segments[this.segments.indexOf(batch[0]) - 1];
			let parser = new SideRead.protocol.SegmentParser([...ids], (id, text, finished) => {
				if (!this.jobs.has(job) || !ids.has(id)) return;
				this._setTranslation(id, text, finished);
				if (finished) {
					ids.delete(id);
					this.store.setTranslation(this.lang, this.byId.get(id).hash, text);
					this._updateStatus();
				}
			});
			let job = SideRead.engine.start({
				system: SideRead.protocol.systemPrompt(this.lang),
				prompt: SideRead.protocol.userPrompt({
					title: this.attachment.parentItem?.getField('title'),
					glossary: pref('glossary'),
					context: before && before.kind !== 'heading' ? before.text.slice(-400) : '',
					segments: batch
				}),
				onText: text => parser.push(text)
			});
			this.jobs.set(job, ids);
			let error = null;
			try {
				await job.done;
				if (this.jobs.has(job)) parser.end();
			}
			catch (e) {
				error = e;
			}
			// Paused or closed in the meantime: pause() has already put the paragraphs back
			if (!this.jobs.delete(job) || this.destroyed) return;
			this.firstDone = true;
			for (let id of ids) {
				let n = (this.attempts.get(id) || 0) + (error ? 0 : 1);
				this.attempts.set(id, n);
				if (n >= 2 && !this.store.getTranslation(this.lang, this.byId.get(id).hash)) {
					this.failed.add(id);
					this._setWaiting(id, t('failed'), true);
				}
				else {
					this._putBack(id);
				}
			}
			if (error) {
				Zotero.logError(error);
				for (let id of this.urgent) this._putBack(id);
				this.urgent = [];
				this.started = true;
				this.pause();
				this.showMessage(SideRead.main.errorText(error));
				return;
			}
			if (ids.size && this.paused) {
				// A single retry while paused: try once more right away
				for (let id of ids) {
					if (this.pending.delete(id)) this.urgent.push(id);
				}
			}
			this._pump();
		}

		/* ---- PDF position ---- */

		goTo(s) {
			this._select(s.id);
			this._suppressFollow = Date.now() + 1500;
			let first = s.parts[0];
			this.reader.navigate({ position: { pageIndex: first.pageIndex, rects: first.rects } });
		}

		_select(id) {
			this.list.querySelector('.sr-active')?.classList.remove('sr-active');
			this.views.get(id).root.classList.add('sr-active');
		}

		_pdfPosition() {
			try {
				let view = this.view;
				if (!view._iframeWindow.PDFViewerApplication) {
					// Zotero 10 Reading Mode shows reflowed text over the PDF, so only the page is known
					let pageIndex = view._getVisiblePageIndex();
					return Number.isInteger(pageIndex) ? { pageIndex, top: Infinity, low: -Infinity } : null;
				}
				let viewer = view._iframeWindow.PDFViewerApplication.pdfViewer;
				let pageIndex = viewer.currentPageNumber - 1;
				let page = viewer.getPageView(pageIndex);
				let container = viewer.container;
				// Visible band of the page in PDF units, measured from the page's bottom edge
				let height = page.viewport.height;
				let scale = page.viewport.scale;
				let offset = container.scrollTop - (page.div.offsetTop + page.div.clientTop);
				let bottom = page.viewport.viewBox[1];
				return {
					pageIndex,
					top: bottom + (height - offset) / scale,
					low: bottom + (height - offset - container.clientHeight) / scale
				};
			}
			catch {
				return null;
			}
		}

		_tick() {
			if (!this.root.isConnected || !this.browser.isConnected) {
				this.onClose();
				return;
			}
			if (!this.ready || !pref('follow') || this.root.matches(':hover, :focus-within') || Date.now() < (this._suppressFollow || 0)) return;
			let pos = this._pdfPosition();
			if (!pos) return;
			let sig = `${pos.pageIndex}:${Math.round(pos.top)}`;
			if (sig === this._lastPos) return;
			this._lastPos = sig;
			let inView = s => s.parts.some((p) => {
				if (p.pageIndex !== pos.pageIndex) return false;
				let [, y1, , y2] = SideRead.segments.bounds(p.rects);
				return y1 < pos.top && y2 > pos.low;
			});
			let onScreen = this.segments.filter(inView);
			if (!onScreen.length) return;
			let box = this.list.getBoundingClientRect();
			let visible = onScreen.some((s) => {
				let r = this.views.get(s.id).root.getBoundingClientRect();
				return r.bottom > box.top + 20 && r.top < box.bottom - 60;
			});
			if (!visible) {
				let r = this.views.get(onScreen[0].id).root.getBoundingClientRect();
				this.list.scrollTop += r.top - box.top - 8;
			}
		}

		/* ---- Notes ---- */

		get editable() {
			return this.attachment.isEditable();
		}

		_refreshAnnotation(s) {
			let v = this.views.get(s.id);
			if (!v?.highlight) return;
			let item = SideRead.notes.find(this.attachment, this.store, s);
			v.root.classList.toggle('sr-highlighted', !!item);
			v.highlight.textContent = t(item ? 'unhighlight' : 'highlight');
			let comment = item?.annotationComment || '';
			if (comment && !v.note) this._addNoteBox(s);
			if (v.note && v.note !== this.doc.activeElement && !v.noteTimer) {
				if (item || !v.note.value) v.note.value = comment;
				else {
					// The annotation was deleted in the reader
					v.noteWrap.remove();
					v.note = v.noteWrap = null;
				}
				if (v.note) this._fit(v.note);
			}
		}

		refreshAnnotations() {
			if (!this.ready) return;
			for (let s of this.segments) this._refreshAnnotation(s);
		}

		_fit(area) {
			area.style.height = 'auto';
			area.style.height = `${Math.max(52, area.scrollHeight + 2)}px`;
		}

		_addNoteBox(s) {
			let v = this.views.get(s.id);
			v.noteWrap = this.el('div', 'sr-note');
			v.note = this.el('textarea');
			v.note.placeholder = t('notePlaceholder');
			v.note.setAttribute('aria-label', t('note'));
			v.noteState = this.el('span', 'sr-note-state');
			v.note.addEventListener('input', () => {
				this._fit(v.note);
				v.noteState.textContent = '';
				clearTimeout(v.noteTimer);
				v.noteTimer = setTimeout(() => this.saveNote(s), 800);
			});
			v.note.addEventListener('blur', () => {
				if (v.noteTimer) this.saveNote(s);
			});
			v.noteWrap.append(v.note, v.noteState);
			v.root.append(v.noteWrap);
		}

		openNote(s) {
			if (!this.editable) {
				this.showMessage(t('readOnly'), { transient: true });
				return;
			}
			let v = this.views.get(s.id);
			if (!v.note) this._addNoteBox(s);
			v.note.focus();
		}

		/** Runs annotation writes one after another, so quick edits cannot create two highlights. */
		_queueWrite(fn) {
			this._writes = (this._writes || Promise.resolve()).then(fn).catch((e) => {
				Zotero.logError(e);
				if (!this.destroyed) this.showMessage(t('saveFailed', e.message));
				return null;
			});
			return this._writes;
		}

		saveNote(s) {
			let v = this.views.get(s.id);
			clearTimeout(v.noteTimer);
			v.noteTimer = null;
			let comment = v.note.value.trim();
			return this._queueWrite(async () => {
				if (!comment && !SideRead.notes.find(this.attachment, this.store, s)) return;
				await this._save(s, comment);
				if (v.noteState) v.noteState.textContent = t('saved');
			});
		}

		async _save(s, comment) {
			let pageIndex = s.parts[0].pageIndex;
			let pageLabel = null;
			try {
				pageLabel = this.view._pageLabels?.[pageIndex] || null;
			}
			catch {}
			await SideRead.notes.save({
				attachment: this.attachment, store: this.store, segment: s,
				page: this.pages[pageIndex], pageLabel, comment
			});
			await this.store.flush();
			if (!this.destroyed) this._refreshAnnotation(s);
		}

		toggleHighlight(s) {
			if (!this.editable) {
				this.showMessage(t('readOnly'), { transient: true });
				return null;
			}
			return this._queueWrite(async () => {
				let item = SideRead.notes.find(this.attachment, this.store, s);
				if (!item) {
					await this._save(s, '');
					return;
				}
				if (item.annotationComment && !Services.prompt.confirm(this.doc.defaultView, 'SideRead', SideRead.i18n.t('confirmRemove'))) return;
				let v = this.views.get(s.id);
				if (v.note) {
					v.noteWrap.remove();
					v.note = v.noteWrap = null;
				}
				await SideRead.notes.remove({ attachment: this.attachment, store: this.store, segment: s });
				await this.store.flush();
				this._refreshAnnotation(s);
			});
		}

		async export(full) {
			if (!this.ready) return null;
			if (!this.editable) {
				this.showMessage(t('readOnly'), { transient: true });
				return null;
			}
			await this._flushNotes();
			let entries = this.segments.map((segment) => {
				let annotation = SideRead.notes.find(this.attachment, this.store, segment);
				return {
					segment, annotation,
					translation: this.store.getTranslation(this.lang, segment.hash),
					comment: annotation?.annotationComment || ''
				};
			});
			if (!full) entries = entries.filter(e => e.annotation);
			if (!entries.length) {
				this.showMessage(t('nothingToExport'), { transient: true });
				return null;
			}
			let title = this.attachment.parentItem?.getField('title') || this.attachment.getField('title');
			return this._queueWrite(async () => {
				let note = await SideRead.notes.createNote(this.attachment, SideRead.notes.toHTML({
					heading: t(full ? 'fullTitle' : 'noteTitle', title),
					entries, full, t,
					attachmentURI: SideRead.notes.openURI(this.attachment)
				}));
				this.showMessage(t('exported'), { transient: true });
				return note;
			});
		}

		async _flushNotes() {
			for (let s of this.segments) {
				if (this.views.get(s.id)?.noteTimer) this.saveNote(s);
			}
			await this._writes;
		}

		destroy() {
			if (this.destroyed) return;
			if (this.ready) this._flushNotes();
			this.destroyed = true;
			clearInterval(this._timer);
			clearTimeout(this._messageTimer);
			for (let job of this.jobs.keys()) job.cancel();
			this.jobs.clear();
			this.store?.flush();
			this.splitter.remove();
			this.root.remove();
			if (this.host.isConnected) {
				if (this._hostStyle === null) this.host.removeAttribute('style');
				else this.host.setAttribute('style', this._hostStyle);
				this.browser.style.minWidth = '';
			}
		}
	}

	return { Panel };
})();
