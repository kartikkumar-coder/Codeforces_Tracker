import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function recoveryConfiguration(source) {
  const values = parseEnv(source);
  const required = ['RESEND_API_KEY', 'NOTIFICATION_FROM_EMAIL', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];
  const missing = required.filter(name => !values[name]?.trim());
  if (missing.length) throw new Error('Missing settings: ' + missing.join(', '));
  const sender = values.NOTIFICATION_FROM_EMAIL.trim();
  const address = sender.match(/^(?:[^<>\r\n]+<([^<>\s]+)>|([^<>\s]+))$/);
  if (!address || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address[1] ?? address[2])) {
    throw new Error('NOTIFICATION_FROM_EMAIL must contain a valid sender address.');
  }
  return {
    secrets: { RESEND_API_KEY: values.RESEND_API_KEY.trim(), NOTIFICATION_FROM_EMAIL: sender },
    cloudflare: { CLOUDFLARE_API_TOKEN: values.CLOUDFLARE_API_TOKEN.trim(), CLOUDFLARE_ACCOUNT_ID: values.CLOUDFLARE_ACCOUNT_ID.trim() },
  };
}

export function installRecoveryConfiguration(config, run = spawnSync) {
  const result = run(process.execPath, [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), 'secret', 'bulk'], {
    cwd: root,
    env: { ...process.env, ...config.cloudflare, WRANGLER_SEND_METRICS: 'false', CI: 'true' },
    input: JSON.stringify(config.secrets), encoding: 'utf8', maxBuffer: 1024 * 1024,
  });
  if (result.error || result.status !== 0) throw new Error('Wrangler could not install the Worker secrets. Check account access and retry.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const mode = process.argv[2] ?? '--check';
    if (!['--check', '--apply'].includes(mode) || process.argv.length > 3) throw new Error('Use --check or --apply.');
    const config = recoveryConfiguration(readFileSync(path.join(root, '.env.cloudflare'), 'utf8'));
    if (mode === '--apply') {
      installRecoveryConfiguration(config);
      console.log('Recovery email secrets installed on the Worker.');
    } else {
      console.log('Required settings are present. Sender ownership must be verified with Resend.');
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Recovery configuration failed.');
    process.exitCode = 1;
  }
}
