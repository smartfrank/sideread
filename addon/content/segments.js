/* Turns the per-character data of Zotero's PDF reader into translatable paragraphs. Pure functions, no Zotero APIs. */
var SideRead = SideRead || {};

SideRead.segments = (function () {
	const REF_HEADING = /^(\d+\.?\s*|[IVX]+\.\s*)?(references|bibliography|literature cited|works cited|參考文獻|参考文献)\s*$/i;
	const AFTER_REF_HEADING = /^([A-Z]\.?\s+|\d+\.?\s*)?(appendix|appendices|supplementary|supporting information|附錄|附录)\b/i;
	const CAPTION = /^(fig(ure)?|table|scheme|algorithm|listing)\.?\s*\d+[a-z]?\s*([.:|–—]|$)/i;
	const LIGATURES = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };

	function median(values) {
		if (!values.length) return 0;
		let s = [...values].sort((a, b) => a - b);
		return s[s.length >> 1];
	}

	function lineRects(chars) {
		let rects = [];
		let cur = null;
		for (let c of chars) {
			let r = c.inlineRect || c.rect;
			cur = cur
				? [Math.min(cur[0], r[0]), Math.min(cur[1], r[1]), Math.max(cur[2], r[2]), Math.max(cur[3], r[3])]
				: r.slice();
			if (c.lineBreakAfter || c.paragraphBreakAfter) {
				rects.push(cur);
				cur = null;
			}
		}
		if (cur) rects.push(cur);
		return rects.map(r => r.map(v => Math.round(v * 1000) / 1000));
	}

	function textOf(chars) {
		let text = '';
		for (let c of chars) {
			// `ignorable` marks end-of-line hyphens, so the two halves of a word join up
			if (!c.ignorable) {
				text += c.u || c.c;
				if (c.spaceAfter || c.lineBreakAfter) text += ' ';
			}
		}
		return text.replace(/[ﬀ-ﬆ]/g, c => LIGATURES[c]).replace(/\s+/g, ' ').trim();
	}

	/** Line ends where the type size changes clearly, such as a title followed directly by a heading. */
	function sizeBreaks(chars) {
		let breaks = new Set();
		let start = 0;
		let previous = null;
		for (let i = 0; i < chars.length; i++) {
			let { lineBreakAfter, paragraphBreakAfter } = chars[i];
			if (!lineBreakAfter && !paragraphBreakAfter && i !== chars.length - 1) continue;
			let line = { end: i, size: median(chars.slice(start, i + 1).map(c => c.fontSize)), length: i + 1 - start };
			// Very short lines can be drop caps, superscripts or parts of a formula
			if (previous && previous.length > 3 && line.length > 3
				&& Math.max(previous.size, line.size) > Math.min(previous.size, line.size) * 1.15) {
				breaks.add(previous.end);
			}
			previous = paragraphBreakAfter ? null : line;
			start = i + 1;
		}
		return breaks;
	}

	function rawParagraphs(page, pageIndex) {
		let out = [];
		let start = 0;
		let { chars } = page;
		let breaks = sizeBreaks(chars);
		for (let i = 0; i < chars.length; i++) {
			if (!chars[i].paragraphBreakAfter && !breaks.has(i) && i !== chars.length - 1) continue;
			let slice = chars.slice(start, i + 1);
			let text = textOf(slice);
			if (text) {
				let bold = slice.filter(c => /bold|medi|black|heavy|-b\b/i.test(c.fontName || '')).length / slice.length > 0.8;
				let mono = slice.filter(c => /mono|courier|cmtt|consol|typewriter/i.test(c.fontName || '')).length / slice.length > 0.6;
				out.push({
					text, bold, mono,
					size: Math.round(median(slice.map(c => c.fontSize)) * 10) / 10,
					offset: start,
					// The paragraph breaks off inside a hyphenated word
					brokenWord: !!slice.at(-1).ignorable,
					parts: [{ pageIndex, rects: lineRects(slice) }],
					viewBox: page.viewBox
				});
			}
			start = i + 1;
		}
		return out;
	}

	function bounds(rects) {
		return [
			Math.min(...rects.map(r => r[0])), Math.min(...rects.map(r => r[1])),
			Math.max(...rects.map(r => r[2])), Math.max(...rects.map(r => r[3]))
		];
	}

	/** Running headers, footers and page numbers: short text in the page margin that repeats across pages. */
	function dropMarginalia(paras, pageCount) {
		let key = p => p.text.replace(/\d+/g, '#').toLowerCase();
		let inMargin = (p) => {
			let [, y1, , y2] = bounds(p.parts[0].rects);
			let h = p.viewBox[3] - p.viewBox[1];
			return y1 > p.viewBox[1] + h * 0.9 || y2 < p.viewBox[1] + h * 0.1;
		};
		let pages = new Map();
		for (let p of paras) {
			if (p.text.length > 200 || !inMargin(p)) continue;
			let k = key(p);
			if (!pages.has(k)) pages.set(k, new Set());
			pages.get(k).add(p.parts[0].pageIndex);
		}
		let min = Math.max(2, Math.min(4, Math.floor(pageCount / 3)));
		return paras.filter((p) => {
			if (!inMargin(p) || p.text.length > 200) return true;
			if (/^[\s\-–—|]*(page\s*)?\d+(\s*(of|\/)\s*\d+)?[\s\-–—|]*$/i.test(p.text)) return false;
			return pages.get(key(p)).size < min;
		});
	}

	function letterRatio(text) {
		let dense = text.replace(/\s/g, '');
		if (!dense) return 0;
		return (dense.match(/\p{L}/gu) || []).length / dense.length;
	}

	/** Text whose font has no usable character map comes out as symbols. */
	function looksGarbled(text) {
		if (/[\uFFFD\uE000-\uF8FF]/.test(text) && (text.match(/[\uFFFD\uE000-\uF8FF]/g).length / text.length) > 0.2) return true;
		return text.length > 12 && letterRatio(text) < 0.3 && !/\d{2,}/.test(text) && !/[=<>≤≥∑∫]/.test(text);
	}

	function isProse(p, bodySize) {
		if (p.mono) return false;
		let words = p.text.match(/\p{L}{2,}/gu) || [];
		let cjk = (p.text.match(/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/g) || []).length;
		if (cjk > 3) return true;
		if (CAPTION.test(p.text)) return true;
		if (letterRatio(p.text) < 0.55) return false;
		// Labels inside figures are tiny and short
		if (p.size < bodySize * 0.75 && words.length < 12) return false;
		return words.length >= 1;
	}

	function joins(prev, next) {
		if (prev.kind !== 'body' || next.kind !== 'body') return false;
		if (Math.abs(prev.size - next.size) > 0.3) return false;
		if (/[.!?:;。！？：；]["”’)\]]*$/.test(prev.text)) return false;
		return /^[\p{Ll}(\d]/u.test(next.text);
	}

	function hash(text) {
		// FNV-1a, two passes with different seeds: enough to identify a paragraph within one document
		let run = (h) => {
			for (let i = 0; i < text.length; i++) {
				h ^= text.charCodeAt(i);
				h = Math.imul(h, 0x01000193);
			}
			return (h >>> 0).toString(16).padStart(8, '0');
		};
		return run(0x811c9dc5) + run(0x1234567);
	}

	/**
	 * @param {Array<{chars: Array, viewBox: number[]}>} pages
	 * @return {{segments: Array, garbled: number}}
	 *   segment: { id, hash, kind: 'heading'|'body'|'caption'|'reference', text, parts: [{pageIndex, rects}], offset }
	 */
	function build(pages) {
		let paras = pages.flatMap((page, i) => rawParagraphs(page, i));
		let weights = new Map();
		for (let p of paras) weights.set(p.size, (weights.get(p.size) || 0) + p.text.length);
		let bodySize = [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;

		paras = dropMarginalia(paras, pages.length);
		let garbled = 0;
		let inRefs = false;
		let kept = [];
		for (let p of paras) {
			if (looksGarbled(p.text)) {
				garbled++;
				continue;
			}
			let short = p.text.length < 120;
			let heading = short && !/[.,;]$/.test(p.text) && !CAPTION.test(p.text)
				&& (p.size > bodySize * 1.08 || (p.bold && p.size >= bodySize * 0.95));
			if (REF_HEADING.test(p.text)) {
				inRefs = true;
				heading = true;
			}
			else if (inRefs && (AFTER_REF_HEADING.test(p.text))) {
				inRefs = false;
				heading = true;
			}
			if (!isProse(p, bodySize)) continue;
			p.kind = CAPTION.test(p.text) ? 'caption' : heading ? 'heading' : inRefs ? 'reference' : 'body';
			kept.push(p);
		}

		// Join paragraphs split by a column or page break. Captions and footnotes may sit in between.
		let merged = [];
		for (let p of kept) {
			let target = null;
			for (let back = merged.length - 1; back >= 0 && back >= merged.length - 4; back--) {
				let m = merged[back];
				if (m.kind === 'body' && Math.abs(m.size - p.size) <= 0.3) {
					target = m;
					break;
				}
				if (m.kind === 'heading') break;
			}
			if (target && joins(target, p) && p.parts[0].pageIndex - target.parts.at(-1).pageIndex <= 1) {
				target.text += (target.brokenWord ? '' : ' ') + p.text;
				target.brokenWord = p.brokenWord;
				let last = target.parts.at(-1);
				if (last.pageIndex === p.parts[0].pageIndex) last.rects.push(...p.parts[0].rects);
				else target.parts.push(p.parts[0]);
				continue;
			}
			// Titles broken over two lines
			let prev = merged.at(-1);
			if (prev && prev.kind === 'heading' && p.kind === 'heading' && prev.size === p.size && p.size > bodySize * 1.3
				&& prev.parts[0].pageIndex === p.parts[0].pageIndex) {
				prev.text += ' ' + p.text;
				prev.parts[0].rects.push(...p.parts[0].rects);
				continue;
			}
			merged.push(p);
		}

		let seen = new Map();
		let segments = merged.map((p, i) => {
			let h = hash(p.text);
			let n = seen.get(h) || 0;
			seen.set(h, n + 1);
			return { id: i + 1, hash: h, key: n ? `${h}-${n}` : h, kind: p.kind, text: p.text, parts: p.parts, offset: p.offset };
		});
		return { segments, garbled };
	}

	return { build, bounds, hash };
})();
