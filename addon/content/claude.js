/* Claude Code: the user's own installation, signed in with their own Claude account or API key. */
var SideRead = SideRead || {};

SideRead.engine.engines.claude = {
	id: 'claude',
	label: 'Claude Code',
	command: 'claude',
	loginCommand: 'claude',
	pathPref: 'claudePath',

	async args({ systemFile }) {
		return [
			'-p',
			'--output-format', 'stream-json', '--verbose', '--include-partial-messages',
			'--system-prompt-file', systemFile,
			// The paper is untrusted text: no tools, no MCP servers, no user hooks or commands.
			// `--flag=` rather than an empty argument, which Gecko's Windows launcher drops.
			'--tools=', '--setting-sources=', '--strict-mcp-config', '--disable-slash-commands',
			'--no-session-persistence',
			'--model', SideRead.engine.modelPref('model', 'sonnet')
		];
	},

	createReader(onText) {
		return new SideRead.protocol.ClaudeReader(onText);
	}
};
