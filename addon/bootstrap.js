/* global Zotero, Services */
var SideRead;

function install() {}

async function startup({ id, version, rootURI }) {
	let scope = { Zotero, Services, ChromeUtils, Components, Cu: Components.utils, IOUtils, PathUtils };
	for (let file of ['i18n', 'segments', 'protocol', 'engine', 'claude', 'codex', 'store', 'notes', 'panel', 'main']) {
		Services.scriptloader.loadSubScript(`${rootURI}content/${file}.js`, scope);
	}
	SideRead = scope.SideRead;
	// Exposed for the settings pane and for debugging in Tools → Developer → Run JavaScript
	Zotero.SideRead = SideRead;
	await SideRead.main.startup({ id, version, rootURI });
}

function shutdown(_data, reason) {
	const APP_SHUTDOWN = 2;
	SideRead?.main.shutdown(reason === APP_SHUTDOWN);
	delete Zotero.SideRead;
	SideRead = undefined;
}

function uninstall() {}
