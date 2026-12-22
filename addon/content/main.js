/* Wires the plugin into Zotero: toolbar button, stylesheet, settings pane. */
var SideRead = SideRead || {};

SideRead.main = (function () {
	const HTML = 'http://www.w3.org/1999/xhtml';
	const SVG = 'http://www.w3.org/2000/svg';
	const t = SideRead.i18n.t;
	let id;
	let rootURI;
	let notifierID;
	let panels = new Map(); // reader -> Panel

	function errorText(e) {
		switch (e.kind) {
			case 'notFound': return t('errNotFound', e.engine.label);
			case 'auth': return t('errAuth', e.engine.label, e.engine.loginCommand);
			case 'limit': return t('errLimit', e.engine.label);
			case 'outdated': return t('errOutdated', e.engine.label);
			default: return e.engine ? t('errEngine', e.engine.label, e.message) : t('errOther', e.message);
		}
	}

	function addStyles(doc) {
		if (doc.getElementById('sideread-style')) return;
		let link = doc.createElementNS(HTML, 'link');
		link.id = 'sideread-style';
		link.rel = 'stylesheet';
		link.href = `${rootURI}content/panel.css`;
		doc.documentElement.append(link);
	}

	function closePanel(reader) {
		let panel = panels.get(reader);
		if (!panel) return;
		panels.delete(reader);
		panel.destroy();
		updateButton(reader);
	}

	function openPanel(reader) {
		addStyles(reader._iframe.ownerDocument);
		let panel = new SideRead.panel.Panel(reader, () => closePanel(reader));
		panels.set(reader, panel);
		updateButton(reader);
		panel.load().catch((e) => {
			Zotero.logError(e);
			panel.showMessage(t('errOther', e.message));
		});
		return panel;
	}

	function toggle(reader) {
		if (panels.has(reader)) closePanel(reader);
		else openPanel(reader);
	}

	function updateButton(reader) {
		try {
			reader._iframeWindow?.document.querySelector('.sideread-toggle')?.classList.toggle('active', panels.has(reader));
		}
		catch {
			// The reader has been closed
		}
	}

	function makeButton(reader, doc) {
		let button = doc.createElement('button');
		button.className = 'toolbar-button sideread-toggle';
		button.classList.toggle('active', panels.has(reader));
		button.title = t('toggle');
		button.setAttribute('aria-label', t('toggle'));
		button.tabIndex = -1;
		let svg = doc.createElementNS(SVG, 'svg');
		for (let [k, v] of Object.entries({ width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.25, 'stroke-linecap': 'round' })) {
			svg.setAttribute(k, v);
		}
		let path = doc.createElementNS(SVG, 'path');
		path.setAttribute('d', 'M3.5 3.5h13a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM10 3.5v13M5 7.5h2.5M5 10h2.5M5 12.5h2M12.5 7.5H15M12.5 10H15M12.5 12.5h2');
		svg.append(path);
		button.append(svg);
		button.addEventListener('click', () => toggle(reader));
		return button;
	}

	function onRenderToolbar({ reader, doc, append }) {
		if (reader._type !== 'pdf') return;
		append(makeButton(reader, doc));
	}

	async function startup(data) {
		({ id, rootURI } = data);
		Zotero.Reader.registerEventListener('renderToolbar', onRenderToolbar, id);
		// Readers that were already open have drawn their toolbar
		for (let reader of Zotero.Reader._readers) {
			let doc = reader._iframeWindow?.document;
			let sections = doc?.querySelector('.toolbar .custom-sections');
			if (reader._type !== 'pdf' || !sections || doc.querySelector('.sideread-toggle')) continue;
			let section = doc.createElement('div');
			section.className = 'section';
			section.append(makeButton(reader, doc));
			sections.append(section);
		}
		notifierID = Zotero.Notifier.registerObserver({
			notify(event, type) {
				if (type === 'item' && ['modify', 'delete', 'trash'].includes(event)) {
					for (let panel of panels.values()) panel.refreshAnnotations();
				}
			}
		}, ['item'], 'sideread');
		await Zotero.PreferencePanes.register({
			pluginID: id,
			src: `${rootURI}content/preferences.xhtml`,
			label: 'SideRead',
			image: `${rootURI}content/icons/icon.svg`,
			scripts: [`${rootURI}content/preferences.js`]
		});
	}

	function shutdown() {
		for (let reader of [...panels.keys()]) closePanel(reader);
		if (notifierID) Zotero.Notifier.unregisterObserver(notifierID);
		for (let reader of Zotero.Reader._readers) {
			try {
				reader._iframeWindow?.document.querySelector('.sideread-toggle')?.closest('.section')?.remove();
			}
			catch {}
		}
		for (let win of Services.wm.getEnumerator(null)) {
			win.document.getElementById('sideread-style')?.remove();
		}
	}

	/** Used by the settings pane. */
	async function testConnection() {
		let out = '';
		let parser = new SideRead.protocol.SegmentParser([1], (_id, text) => {
			out = text;
		});
		let lang = Zotero.Prefs.get('extensions.sideread.targetLang', true) || 'zh-TW';
		await SideRead.engine.start({
			system: SideRead.protocol.systemPrompt(lang),
			prompt: SideRead.protocol.userPrompt({ segments: [{ id: 1, text: 'The connection works.' }] }),
			onText: text => parser.push(text)
		}).done;
		parser.end();
		return out;
	}

	return { startup, shutdown, openPanel, closePanel, panels, errorText, testConnection };
})();
