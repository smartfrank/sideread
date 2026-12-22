/* Per-attachment cache of translations and links to annotations, kept in the Zotero data folder. */
var SideRead = SideRead || {};

SideRead.store = (function () {
	const { setTimeout, clearTimeout } = ChromeUtils.importESModule('resource://gre/modules/Timer.sys.mjs');

	class Store {
		constructor(path) {
			this.path = path;
			this.data = { version: 1, translations: {}, annotations: {} };
			this._timer = null;
			this._writing = Promise.resolve();
		}

		static async open(item) {
			let dir = PathUtils.join(Zotero.DataDirectory.dir, 'sideread', 'cache');
			await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
			let store = new Store(PathUtils.join(dir, `${item.libraryID}-${item.key}.json`));
			try {
				if (await IOUtils.exists(store.path)) {
					let data = await IOUtils.readJSON(store.path);
					if (data?.version === 1) store.data = data;
				}
			}
			catch (e) {
				// Keep a damaged file instead of overwriting it
				Zotero.logError(e);
				await IOUtils.move(store.path, `${store.path}.damaged`).catch(Zotero.logError);
			}
			return store;
		}

		getTranslation(lang, hash) {
			return this.data.translations[lang]?.[hash] || null;
		}

		setTranslation(lang, hash, text) {
			(this.data.translations[lang] ||= {})[hash] = text;
			this._schedule();
		}

		getAnnotationKey(key) {
			return this.data.annotations[key] || null;
		}

		setAnnotationKey(key, annotationKey) {
			if (annotationKey) this.data.annotations[key] = annotationKey;
			else delete this.data.annotations[key];
			this._schedule();
		}

		_schedule() {
			this._timer ||= setTimeout(() => this.flush(), 1000);
		}

		flush() {
			if (this._timer) {
				clearTimeout(this._timer);
				this._timer = null;
			}
			let json = JSON.stringify(this.data);
			this._writing = this._writing
				.then(() => IOUtils.writeUTF8(this.path, json, { tmpPath: `${this.path}.tmp` }))
				.catch(Zotero.logError);
			return this._writing;
		}
	}

	return { Store };
})();
