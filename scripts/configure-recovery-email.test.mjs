import test from 'node:test';
import assert from 'node:assert/strict';
import { installRecoveryConfiguration, recoveryConfiguration } from './configure-recovery-email.mjs';

const source = [
  'RESEND_API_KEY=re_test_only',
  'NOTIFICATION_FROM_EMAIL="CF Tracker <reset@example.com>"',
  'CLOUDFLARE_API_TOKEN=token_test_only',
  'CLOUDFLARE_ACCOUNT_ID=account_test_only',
  'CF_OWNER_PASSWORD=never_upload_this',
].join('\n');

test('requires all settings and rejects malformed senders', () => {
  assert.throws(() => recoveryConfiguration(''), /Missing settings: RESEND_API_KEY/);
  assert.throws(() => recoveryConfiguration(source.replace('reset@example.com', 'invalid')), /valid sender/);
});

test('passes only the selected provider settings to Wrangler on standard input', () => {
  const config = recoveryConfiguration(source);
  let calls = 0;
  installRecoveryConfiguration(config, (command, args, options) => {
    calls++;
    assert.equal(command, process.execPath);
    assert.deepEqual(args.slice(-2), ['secret', 'bulk']);
    assert.deepEqual(JSON.parse(options.input), {
      RESEND_API_KEY: 're_test_only', NOTIFICATION_FROM_EMAIL: 'CF Tracker <reset@example.com>', EMAIL_PROVIDER: 'resend',
    });
    assert.equal(options.env.CLOUDFLARE_API_TOKEN, 'token_test_only');
    assert.equal(options.env.CF_OWNER_PASSWORD, process.env.CF_OWNER_PASSWORD);
    assert.ok(!options.input.includes('never_upload_this'));
    return { status: 0 };
  });
  assert.equal(calls, 1);
});

test('Brevo requires its own key and selects Brevo without uploading the Resend key', () => {
  assert.throws(() => recoveryConfiguration(source, 'brevo'), /Missing settings: BREVO_API_KEY/);
  assert.throws(() => recoveryConfiguration(source, 'unknown'), /Provider must be/);
  const config = recoveryConfiguration(source + '\nBREVO_API_KEY=brevo_test_only', 'brevo');
  assert.deepEqual(config.secrets, {
    BREVO_API_KEY: 'brevo_test_only', NOTIFICATION_FROM_EMAIL: 'CF Tracker <reset@example.com>', EMAIL_PROVIDER: 'brevo',
  });
  assert.ok(!JSON.stringify(config.secrets).includes('re_test_only'));
});

test('reports failed uploads without exposing credentials', () => {
  assert.throws(() => installRecoveryConfiguration(recoveryConfiguration(source), () => ({ status: 1 })),
    error => /Wrangler could not install/.test(error.message) && !error.message.includes('re_test_only'));
});
