/* Codex CLI: the user's own installation, signed in with their own ChatGPT account or API key. */
var SideRead = SideRead || {};

SideRead.engine.engines.codex = (function () {
	// The paper is untrusted text, so everything that lets the model act is turned off
	const DISABLE = [
		'shell_tool', 'unified_exec', 'code_mode_host', 'apps', 'plugins', 'hooks', 'browser_use', 'computer_use',
		'image_generation', 'view_image', 'multi_agent', 'multi_agent_v2', 'goals', 'sleep_tool', 'tool_suggest'
	];
	let features = new Map(); // command -> Promise<string[]>

	/** Codex refuses to start when told to disable a feature it does not know, and the set differs by version. */
	function supported(command) {
		if (!features.has(command)) {
			let promise = SideRead.engine.output(command, ['features', 'list'])
				.then(out => SideRead.protocol.parseCodexFeatures(out, DISABLE));
			promise.catch(() => features.delete(command));
			features.set(command, promise);
		}
		return features.get(command);
	}

	return {
		id: 'codex',
		label: 'Codex',
		command: 'codex',
		loginCommand: 'codex login',
		pathPref: 'codexPath',
		winLocalPaths: [['Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe']],

		async args({ command, systemFile }) {
			let disable = await supported(command);
			if (!disable.includes('shell_tool')) {
				throw new SideRead.engine.EngineError('outdated', 'shell_tool', this);
			}
			let model = SideRead.engine.modelPref('codexModel', null);
			return [
				'exec', '--json', '--ephemeral', '--skip-git-repo-check',
				'--ignore-user-config', '--ignore-rules', '--sandbox', 'read-only',
				...disable.flatMap(name => ['--disable', name]),
				'-c', `model_instructions_file=${systemFile}`,
				'-c', 'model_reasoning_effort=low',
				'-c', 'approval_policy=never',
				'-c', 'web_search=disabled',
				'-c', 'skills.include_instructions=false',
				...(model ? ['--model', model] : []),
				'-'
			];
		},

		createReader(onText) {
			return new SideRead.protocol.CodexReader(onText);
		}
	};
})();
