// Tests for the pure modules: node --test test/run.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({});
for (const f of ['segments', 'protocol']) {
	vm.runInContext(fs.readFileSync(path.join(root, 'addon/content', `${f}.js`), 'utf8'), ctx);
}
const { segments, protocol } = ctx.SideRead;
const plain = v => JSON.parse(JSON.stringify(v));

// Builds page data in the shape of Zotero's getPageData()
function page(paras) {
	const chars = [];
	for (const { text, y = 500, size = 10, font = 'Times', hyphen = false } of paras) {
		[...text].forEach((c, i) => {
			if (c === ' ') return;
			const last = i === text.length - 1;
			const rect = [50 + i, y, 51 + i, y + size];
			chars.push({
				c, u: c, rect, inlineRect: rect, fontSize: size, fontName: font,
				spaceAfter: text[i + 1] === ' ', lineBreakAfter: last, paragraphBreakAfter: last,
				ignorable: last && hyphen
			});
		});
	}
	return { chars, viewBox: [0, 0, 600, 800] };
}
const long = 'This is a reasonably long body paragraph that sets the main font size of the document.';

test('joins a paragraph continued on the next page and keeps both positions', () => {
	const { segments: s } = segments.build([
		page([{ text: long }, { text: 'The sentence goes on and' }]),
		page([{ text: 'ends on the following page.' }])
	]);
	assert.equal(s.length, 2);
	assert.equal(s[1].text, 'The sentence goes on and ends on the following page.');
	assert.deepEqual(plain(s[1].parts.map(p => p.pageIndex)), [0, 1]);
});

test('joins a word hyphenated across the break', () => {
	const { segments: s } = segments.build([
		page([{ text: long }, { text: 'We compare the rep-', hyphen: true }]),
		page([{ text: 'resentations of objects.' }])
	]);
	assert.equal(s[1].text, 'We compare the representations of objects.');
});

test('drops page numbers and running headers, keeps references apart', () => {
	const mk = n => page([
		{ text: `Journal of Tests ${n}`, y: 780 }, { text: long }, { text: String(n), y: 20 }
	]);
	const last = page([{ text: 'References', size: 13 }, { text: 'Smith J. A paper about things. 2020.' }]);
	const { segments: s } = segments.build([mk(1), mk(2), mk(3), last]);
	assert.ok(!s.some(x => /Journal of Tests/.test(x.text) || /^\d+$/.test(x.text)));
	assert.equal(s.at(-1).kind, 'reference');
});

test('separates captions from sentences that mention a figure', () => {
	const { segments: s } = segments.build([page([
		{ text: long }, { text: 'Figure 2. An overview.' }, { text: 'Figure 2 shows the overview of the system.' }
	])]);
	assert.deepEqual(plain(s.map(x => x.kind)), ['body', 'caption', 'body']);
});

test('separates a title from the heading right below it', () => {
	const pg = page([{ text: 'A Large Title', size: 17 }, { text: 'Abstract', size: 12 }, { text: long }]);
	pg.chars.find(c => c.paragraphBreakAfter).paragraphBreakAfter = false;
	const { segments: s } = segments.build([pg]);
	assert.deepEqual(plain(s.map(x => x.text)), ['A Large Title', 'Abstract', long]);
});

test('identical paragraphs get distinct keys', () => {
	const { segments: s } = segments.build([page([{ text: long }, { text: long }])]);
	assert.equal(s[0].hash, s[1].hash);
	assert.notEqual(s[0].key, s[1].key);
});

test('parser handles markers split across chunks and ignores unknown ids', () => {
	const done = {};
	const p = new protocol.SegmentParser([1, 2], (id, text, finished) => finished && (done[id] = text));
	for (const c of ['@@', 'S1@@\n第一', '段\n@@S2', '@@\n第二段\n續行\n@@S9@@\n多餘']) p.push(c);
	p.end();
	assert.deepEqual(done, { 1: '第一段', 2: '第二段\n續行' });
});

test('an interrupted stream leaves the last segment unfinished', () => {
	const done = [];
	const p = new protocol.SegmentParser([1, 2], (id, _t, finished) => finished && done.push(id));
	p.push('@@S1@@\n完整\n@@S2@@\n不完');
	assert.deepEqual(done, [1]);
});

test('stream reader collects deltas and the result, and falls back to the result text', () => {
	let text = '';
	const delta = JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '譯文' } } });
	let r = new protocol.ClaudeReader(s => (text += s));
	r.push(delta.slice(0, 20));
	r.push(`${delta.slice(20)}\nnot json\n{"type":"result","is_error":false,"result":"譯文"}`);
	r.end();
	assert.equal(text, '譯文');
	text = '';
	r = new protocol.ClaudeReader(s => (text += s));
	r.push('{"type":"result","is_error":false,"result":"只有結果"}\n');
	r.end();
	assert.equal(text, '只有結果');
});

test('Codex reader takes whole messages and ignores warnings and recovered errors', () => {
	let text = '';
	const r = new protocol.CodexReader(s => (text += s));
	r.push([
		'{"type":"thread.started","thread_id":"x"}',
		'{"type":"item.completed","item":{"type":"error","message":"Code Mode is unavailable"}}',
		'{"type":"error","message":"Reconnecting... 1/5"}',
		JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: '@@S1@@\n譯文' } }),
		'{"type":"turn.completed","usage":{}}'
	].join('\n'));
	r.end();
	assert.equal(text, '@@S1@@\n譯文\n');
	assert.equal(r.succeeded, true);
	const f = new protocol.CodexReader(() => {});
	f.push('{"type":"turn.failed","error":{"message":"You\'ve hit your usage limit."}}\n');
	f.end();
	assert.equal(f.succeeded, false);
	assert.equal(protocol.classifyError(f.error), 'limit');
});

test('only features this Codex version knows are disabled', () => {
	const out = 'apps       stable   true\nshell_tool stable   true\nold_one    removed  false\n';
	assert.deepEqual(plain(protocol.parseCodexFeatures(out, ['shell_tool', 'old_one', 'newer', 'apps'])), ['shell_tool', 'apps']);
});

test('batches start at the page being read, then wrap around', () => {
	const segs = [0, 0, 1, 2].map((pageIndex, i) => ({ id: i + 1, kind: 'body', text: 'x'.repeat(100), parts: [{ pageIndex }] }));
	const ids = b => plain(b.map(s => s.id));
	assert.deepEqual(ids(protocol.nextBatch(segs, new Set([1, 2, 3, 4]), 1, 250)), [3, 4]);
	assert.deepEqual(ids(protocol.nextBatch(segs, new Set([1, 2]), 1, 250)), [1, 2]);
	assert.deepEqual(ids(protocol.nextBatch(segs, new Set([1, 3, 4]), 0, 250)), [1]);
});

test('errors are sorted by what the user has to do', () => {
	assert.equal(protocol.classifyError('Not logged in · Please run /login'), 'auth');
	assert.equal(protocol.classifyError("You've hit your session limit · resets 5pm"), 'limit');
	assert.equal(protocol.classifyError('unknown option'), 'other');
});
