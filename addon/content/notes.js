/* Notes are ordinary Zotero highlight annotations, so they stay in the library without this plugin. */
var SideRead = SideRead || {};

SideRead.notes = (function () {
	const COLOR = '#ffd400';

	function find(attachment, store, segment) {
		let key = store.getAnnotationKey(segment.key);
		if (!key) return null;
		let item = Zotero.Items.getByLibraryAndKey(attachment.libraryID, key);
		return item && !item.deleted && item.isAnnotation() ? item : null;
	}

	function sortIndex(segment, page) {
		let { pageIndex, rects } = segment.parts[0];
		let top = Math.max(0, Math.floor((page.viewBox[3] - page.viewBox[1]) - Math.max(...rects.map(r => r[3]))));
		return [
			String(pageIndex).padStart(5, '0'),
			String(segment.offset).slice(0, 6).padStart(6, '0'),
			String(top).slice(0, 5).padStart(5, '0')
		].join('|');
	}

	/** Creates the highlight if needed and sets its comment. */
	async function save({ attachment, store, segment, page, pageLabel, comment }) {
		let existing = find(attachment, store, segment);
		if (existing) {
			if (existing.annotationComment !== comment) {
				existing.annotationComment = comment;
				await existing.saveTx();
			}
			return existing;
		}
		let first = segment.parts[0];
		let position = { pageIndex: first.pageIndex, rects: first.rects };
		// Zotero highlights can continue onto one following page
		if (segment.parts[1]?.pageIndex === first.pageIndex + 1) position.nextPageRects = segment.parts[1].rects;
		let item = await Zotero.Annotations.saveFromJSON(attachment, {
			key: Zotero.DataObjectUtilities.generateKey(),
			type: 'highlight',
			text: segment.text,
			comment,
			color: COLOR,
			pageLabel: pageLabel || String(first.pageIndex + 1),
			sortIndex: sortIndex(segment, page),
			position,
			tags: []
		});
		store.setAnnotationKey(segment.key, item.key);
		return item;
	}

	async function remove({ attachment, store, segment }) {
		let item = find(attachment, store, segment);
		if (item) await item.eraseTx();
		store.setAnnotationKey(segment.key, null);
	}

	function esc(s) {
		return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	/** entries: [{ segment, translation, comment, annotation }] */
	function toHTML({ heading, entries, attachmentURI, full, t }) {
		let html = `<h1>${esc(heading)}</h1>`;
		for (let { segment, translation, comment, annotation } of entries) {
			let page = segment.parts[0].pageIndex + 1;
			if (segment.kind === 'heading' && full) {
				html += `<h2>${esc(translation || segment.text)}</h2>`;
				if (translation) html += `<p>${esc(segment.text)}</p>`;
			}
			else {
				html += `<blockquote><p>${esc(segment.text)}</p></blockquote>`;
				if (translation) html += translation.split(/\n+/).map(p => `<p>${esc(p)}</p>`).join('');
			}
			if (comment) html += `<p><strong>${esc(t('myNote'))}:</strong> ${esc(comment).replace(/\n/g, '<br/>')}</p>`;
			if (attachmentURI && !(full && segment.kind === 'heading')) {
				let link = `${attachmentURI}?page=${page}${annotation ? `&annotation=${annotation.key}` : ''}`;
				html += `<p><a href="${esc(link)}">${esc(t('page', page))}</a></p>`;
			}
		}
		return `<div data-schema-version="9">${html}</div>`;
	}

	async function createNote(attachment, html) {
		let note = new Zotero.Item('note');
		note.libraryID = attachment.libraryID;
		if (attachment.parentItemID) note.parentID = attachment.parentItemID;
		note.setNote(html);
		await note.saveTx();
		return note;
	}

	function openURI(attachment) {
		let lib = attachment.library;
		let path = lib.libraryType === 'group' ? `groups/${Zotero.Groups.getGroupIDFromLibraryID(attachment.libraryID)}` : 'library';
		return `zotero://open-pdf/${path}/items/${attachment.key}`;
	}

	return { find, save, remove, toHTML, createNote, openURI };
})();
