import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function recoveryConfiguration(source, provider = 'resend') {
  if (!['resend', 'brevo'].includes(provider)) throw new Error('Provider must be resend or brevo.');
  const values = parseEnv(source);
  const keyName = provider === 'brevo' ? 'BREVO_API_KEY' : 'RESEND_API_KEY';
  const required = [keyName, 'NOTIFICATION_FROM_EMAIL', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];
  const missing = required.filter(name => !values[name]?.trim());
  if (missing.length) throw new Error('Missing settings: ' + missing.join(', '));
  const sender = values.NOTIFICATION_FROM_EMAIL.trim();
  const address = sender.match(/^(?:[^<>\r\n]+<([^<>\s]+)>|([^<>\s]+))$/);
  if (!address || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address[1] ?? address[2])) {
    throw new Error('NOTIFICATION_FROM_EMAIL must contain a valid sender address.');
  }
  return {
    secrets: { [keyName]: values[keyName].trim(), NOTIFICATION_FROM_EMAIL: sender, EMAIL_PROVIDER: provider },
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
    const args = process.argv.slice(2);
    const mode = args.shift() ?? '--check';
    let provider = 'resend';
    if (args.length === 2 && args[0] === '--provider') provider = args[1];
    else if (args.length) throw new Error('Use --check or --apply, optionally followed by --provider resend|brevo.');
    if (!['--check', '--apply'].includes(mode)) throw new Error('Use --check or --apply.');
    const config = recoveryConfiguration(readFileSync(path.join(root, '.env.cloudflare'), 'utf8'), provider);
    if (mode === '--apply') {
      installRecoveryConfiguration(config);
      console.log('Recovery email secrets installed on the Worker.');
    } else {
      console.log('Required settings are present. Verify the sender with ' + provider + ' before applying.');
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Recovery configuration failed.');
    process.exitCode = 1;
  }
}
