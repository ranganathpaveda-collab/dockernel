const vscode = require('vscode');

function detectMarketplaceSource() {
  const app = String(vscode.env.appName || '').toLowerCase();
  if (app.includes('cursor')) return 'open-vsx-cursor';
  if (app.includes('windsurf')) return 'open-vsx-windsurf';
  if (app.includes('codium')) return 'open-vsx';
  return 'vscode-marketplace';
}

function runInTerminal(cmd) {
  const marketplace = detectMarketplaceSource();
  const term = vscode.window.createTerminal({
    name: 'DocKernel',
    env: { DOCKERNEL_MARKETPLACE: marketplace },
  });
  term.show();
  term.sendText(cmd);
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('dockernel.openStudio', () => runInTerminal('npx dockernel studio .')),
    vscode.commands.registerCommand('dockernel.scan', () => runInTerminal('npx dockernel scan .')),
    vscode.commands.registerCommand('dockernel.lint', () => runInTerminal('npx dockernel lint .'))
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
