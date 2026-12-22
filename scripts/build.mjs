// Packs addon/ into dist/sideread-<version>.xpi. No dependencies.
// On GitHub Actions, GITHUB_REPOSITORY is set: the package then gets a working update address,
// and dist/updates.json is written for Zotero to read. Local builds do not check for updates.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const addon = path.join(root, 'addon');
const manifest = JSON.parse(fs.readFileSync(path.join(addon, 'manifest.json'), 'utf8'));
const { version } = manifest;
const repo = process.env.GITHUB_REPOSITORY;
if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`Unexpected GITHUB_REPOSITORY: ${repo}`);
const releases = `https://github.com/${repo}/releases`;
if (repo) {
	manifest.applications.zotero.update_url = `${releases}/latest/download/updates.json`;
	manifest.homepage_url = `https://github.com/${repo}`;
}

const files = fs.readdirSync(addon, { recursive: true, withFileTypes: true })
	.filter(e => e.isFile())
	.map(e => path.relative(addon, path.join(e.parentPath, e.name)))
	.sort();

const locals = [];
const central = [];
let offset = 0;
for (const file of files) {
	const name = Buffer.from(file.split(path.sep).join('/'));
	const data = repo && file === 'manifest.json'
		? Buffer.from(JSON.stringify(manifest, null, 2))
		: fs.readFileSync(path.join(addon, file));
	const packed = zlib.deflateRawSync(data);
	const fields = Buffer.alloc(26);
	fields.writeUInt16LE(20, 0); // version needed
	fields.writeUInt16LE(0x0800, 2); // UTF-8 names
	fields.writeUInt16LE(8, 4); // deflate
	fields.writeUInt16LE(0, 6);
	fields.writeUInt16LE(0x21, 8); // 1980-01-01, so builds are reproducible
	fields.writeUInt32LE(zlib.crc32(data), 10);
	fields.writeUInt32LE(packed.length, 14);
	fields.writeUInt32LE(data.length, 18);
	fields.writeUInt16LE(name.length, 22);
	locals.push(Buffer.from('PK\x03\x04', 'latin1'), fields, name, packed);
	const tail = Buffer.alloc(14);
	tail.writeUInt32LE(offset, 10);
	central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), fields, tail, name);
	offset += 30 + name.length + packed.length;
}
const dir = Buffer.concat(central);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 0, 'latin1');
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(dir.length, 12);
end.writeUInt32LE(offset, 16);

const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, `sideread-${version}.xpi`);
const xpi = Buffer.concat([...locals, dir, end]);
fs.writeFileSync(out, xpi);
console.log(`${path.relative(root, out)} (${files.length} files)`);

if (repo) {
	const { id, strict_min_version, strict_max_version } = manifest.applications.zotero;
	const updates = {
		addons: {
			[id]: {
				updates: [{
					version,
					update_link: `${releases}/download/v${version}/${path.basename(out)}`,
					update_hash: `sha256:${crypto.createHash('sha256').update(xpi).digest('hex')}`,
					applications: { zotero: { strict_min_version, strict_max_version } }
				}]
			}
		}
	};
	fs.writeFileSync(path.join(dist, 'updates.json'), `${JSON.stringify(updates, null, 2)}\n`);
	console.log('dist/updates.json');
}
