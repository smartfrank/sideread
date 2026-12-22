/* Shared by the translation engines: finding and running a command-line program that the user installed and signed in to. */
var SideRead = SideRead || {};

SideRead.engine = (function () {
	const { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
	const engines = {};

	class EngineError extends Error {
		constructor(kind, message, engine) {
			super(message);
			this.kind = kind; // 'notFound' | 'auth' | 'limit' | 'other'
			this.engine = engine;
		}
	}

	async function exists(path) {
		try {
			return !!path && await IOUtils.exists(path);
		}
		catch {
			return false;
		}
	}

	/** npm also installs a shell script without an extension, which Windows cannot start; use its sibling. */
	async function runnable(path) {
		if (Zotero.isWin && !/\.(exe|cmd|bat)$/i.test(path)) {
			for (let ext of ['.exe', '.cmd']) {
				if (await exists(path + ext)) return path + ext;
			}
			return null;
		}
		return await exists(path) ? path : null;
	}

	async function findExecutable(engine) {
		let configured = String(Zotero.Prefs.get(`extensions.sideread.${engine.pathPref}`, true) || '').trim().replace(/^"|"$/g, '');
		if (configured) {
			let path = await runnable(configured);
			if (path) return path;
			throw new EngineError('notFound', configured, engine);
		}
		let home = Services.dirsvc.get('Home', Components.interfaces.nsIFile).path;
		let name = engine.command;
		let candidates;
		if (Zotero.isWin) {
			let env = Subprocess.getEnvironment();
			let local = env.LOCALAPPDATA || PathUtils.join(home, 'AppData', 'Local');
			let roaming = env.APPDATA || PathUtils.join(home, 'AppData', 'Roaming');
			candidates = [
				PathUtils.join(home, '.local', 'bin', `${name}.exe`),
				...(engine.winLocalPaths || []).map(parts => PathUtils.join(local, ...parts)),
				PathUtils.join(roaming, 'npm', `${name}.cmd`)
			];
		}
		else {
			candidates = [PathUtils.join(home, '.local', 'bin', name), `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`];
		}
		for (let path of candidates) {
			if (await exists(path)) return path;
		}
		let found = await Subprocess.pathSearch(name).catch(() => null);
		let path = found && await runnable(found);
		if (path) return path;
		throw new EngineError('notFound', name, engine);
	}

	async function workDir() {
		// An empty folder of our own, so no project files or instructions are picked up
		let dir = PathUtils.join(Zotero.DataDirectory.dir, 'sideread', 'run');
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		return dir;
	}

	async function spawn(command, args, workdir) {
		let options = { command, arguments: args, workdir, stderr: 'pipe' };
		if (!Zotero.isWin) {
			// Apps opened from the desktop get a short PATH. Programs installed with npm need the `node` next to them.
			let path = Subprocess.getEnvironment().PATH || '/usr/bin:/bin';
			options.environment = { PATH: `${PathUtils.parent(command)}:${path}` };
			options.environmentAppend = true;
		}
		return Subprocess.call(options);
	}

	async function readAll(pipe, onChunk) {
		let chunk;
		while ((chunk = await pipe.readString())) onChunk(chunk);
	}

	/** Runs a short command and returns what it printed. */
	async function output(command, args) {
		let proc = await spawn(command, args, await workDir());
		await proc.stdin.close();
		let out = '';
		await Promise.all([readAll(proc.stdout, s => (out += s)), readAll(proc.stderr, () => {})]);
		await proc.wait();
		return out;
	}

	function current() {
		return engines[Zotero.Prefs.get('extensions.sideread.engine', true)] || engines.claude;
	}

	/** Translates one prompt with the selected engine. Returns { done, cancel }. */
	function start({ system, prompt, onText }) {
		let engine = current();
		let proc = null;
		let cancelled = false;
		let done = (async () => {
			let command = await findExecutable(engine);
			let dir = await workDir();
			let systemFile = `system-${SideRead.segments.hash(system)}.txt`;
			await IOUtils.writeUTF8(PathUtils.join(dir, systemFile), system);
			let args = await engine.args({ command, systemFile });
			if (cancelled) return;
			proc = await spawn(command, args, dir);
			if (cancelled) proc.kill();

			let reader = engine.createReader(onText);
			let stderr = '';
			let readErr = readAll(proc.stderr, s => (stderr = (stderr + s).slice(-4000)));
			try {
				await proc.stdin.write(prompt);
				await proc.stdin.close();
			}
			catch (e) {
				// The process ended early; its own message below explains why
				Zotero.debug(`SideRead: stdin: ${e}`);
			}
			await readAll(proc.stdout, s => reader.push(s));
			reader.end();
			await readErr;
			let { exitCode } = await proc.wait();
			if (cancelled) return;
			if (exitCode !== 0 || !reader.succeeded) {
				let message = reader.error || stderr.trim() || `exit code ${exitCode}`;
				throw new EngineError(SideRead.protocol.classifyError(message), message.slice(0, 300), engine);
			}
		})();
		return {
			done,
			cancel() {
				cancelled = true;
				proc?.kill();
			}
		};
	}

	/** Model names go on a command line, so only plain characters are accepted. */
	function modelPref(name, fallback) {
		let model = String(Zotero.Prefs.get(`extensions.sideread.${name}`, true) || '').trim();
		return /^[\w.\-\[\]:\/@]+$/.test(model) ? model : fallback;
	}

	return { engines, current, start, output, modelPref, findExecutable, EngineError };
})();
