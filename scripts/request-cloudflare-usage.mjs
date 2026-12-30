// Run as the repository owner. The private key stays in this local process.
import { constants, createDecipheriv, generateKeyPairSync, privateDecrypt, randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const execute = promisify(execFile);
const gh = async args => (await execute('gh', args, { maxBuffer: 10 * 1024 * 1024, timeout: 60000 })).stdout;

export function decryptReport(encoded, privateKey) {
  const envelope = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  const secret = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    Buffer.from(envelope.key, 'base64'));
  const cipher = createDecipheriv('aes-256-gcm', secret, Buffer.from(envelope.iv, 'base64'));
  cipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  return JSON.parse(Buffer.concat([cipher.update(Buffer.from(envelope.data, 'base64')), cipher.final()]).toString('utf8'));
}

async function main() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
  const request = randomBytes(12).toString('hex');
  const recipient = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  await gh(['workflow', 'run', 'cloudflare-usage.yml', '--ref', 'main', '-f', `request_id=${request}`, '-f', `recipient_key=${recipient}`]);
  const deadline = Date.now() + 10 * 60 * 1000;
  let run;
  while (Date.now() < deadline) {
    const runs = JSON.parse(await gh(['run', 'list', '--workflow', 'cloudflare-usage.yml', '--event', 'workflow_dispatch',
      '--limit', '30', '--json', 'databaseId,displayTitle,status,conclusion']));
    run = runs.find(item => item.displayTitle === `usage-${request}`);
    if (run?.status === 'completed') break;
    await sleep(15000);
  }
  if (run?.status !== 'completed' || run.conclusion !== 'success') throw new Error('Workflow did not complete successfully');
  const log = await gh(['run', 'view', String(run.databaseId), '--log']);
  const matches = [...log.matchAll(/USAGE_ENCRYPTED:([A-Za-z0-9+/=]+)/g)];
  if (matches.length !== 1) throw new Error('Encrypted report unavailable');
  console.log(JSON.stringify(decryptReport(matches[0][1], privateKey), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error('Usage request failed. Check owner access and the workflow run.'); process.exitCode = 1; });
}
