import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { performance } from 'node:perf_hooks';
import { redactSensitiveData } from './redactor.mjs';

const execAsync = promisify(exec);

/**
 * Execute a CLI command in the target workspace and return verified stdout/exit proof.
 * @param {{ command: string, cwd: string, timeoutMs?: number }} opts
 */
export async function runCliVerification(opts) {
  const started = performance.now();
  const timeout = opts.timeoutMs ?? 15000;

  let exitCode = 0;
  let stdout = '';
  let stderr = '';

  try {
    const res = await execAsync(opts.command, {
      cwd: opts.cwd,
      timeout,
      maxBuffer: 1024 * 1024,
    });
    stdout = res.stdout || '';
    stderr = res.stderr || '';
  } catch (err) {
    exitCode = typeof err.code === 'number' ? err.code : 1;
    stdout = err.stdout || '';
    stderr = err.stderr || err.message || '';
  }

  const latencyMs = Math.round(performance.now() - started);
  const ok = exitCode === 0;
  const rawOutput = (stdout || stderr || '').trim().slice(0, 2000);
  const { redacted: output } = redactSensitiveData(rawOutput);

  const mdxProofBlock = `> **[${ok ? 'VERIFIED CLI' : 'CLI FAILED'}]** \`${opts.command}\` -> exit code **${exitCode}** (${latencyMs}ms)

\`\`\`text
${output}
\`\`\``;

  return {
    ok,
    command: opts.command,
    exitCode,
    latencyMs,
    output,
    mdxProofBlock,
  };
}
