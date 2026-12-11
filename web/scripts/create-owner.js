#!/usr/bin/env node
/**
 * Creates an Owner account. Run by hand -- there is deliberately NO way to do this inside the app:
 * the Owner is the top of the hierarchy, so nobody signed in to Philview may mint one.
 *
 *   node scripts/create-owner.js --name "Maria Santos" --email maria.santos --forward-to maria@gmail.com
 *   node scripts/create-owner.js ... --apply
 *
 * Dry run by default: checks the input and that the address is free, writes nothing. `--apply`
 * creates the account through `src/lib/staffAccountServer.ts` -- the same path every director and
 * staff account takes -- so the new Owner gets:
 *   - an @philview.org address forwarding to their personal inbox (Cloudflare mails a confirmation
 *     link there first),
 *   - a generated temporary password, emailed to that inbox (Resend, from philview.org),
 *   - the "choose your own password" step at first sign-in, and the 7-day expiry.
 *
 * The temporary password is NOT printed: it goes only to the personal inbox. If that email fails,
 * the new Owner uses "Forgot password?" once their forwarding is confirmed.
 *
 * Credentials: GOOGLE_APPLICATION_CREDENTIALS from the shell, or else from .env.local. The
 * Cloudflare token and the Resend key are read from Secret Manager with `gcloud`, so the script
 * uses exactly what production uses; the Cloudflare account and zone ids come from apphosting.yaml.
 * No secret is ever printed.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PROJECT = 'philview-f38b8';

function parseArgs(argv) {
  const args = { apply: false, name: '', email: '', forwardTo: '' };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--apply') args.apply = true;
    else if (flag === '--name') args.name = argv[++i] ?? '';
    else if (flag === '--email') args.email = argv[++i] ?? '';
    else if (flag === '--forward-to') args.forwardTo = argv[++i] ?? '';
    else throw new Error(`Unknown option: ${flag}`);
  }
  return args;
}

/** "maria.santos" or "maria.santos@philview.org" -> "maria.santos@philview.org"; anything else -> null. */
function workAddress(email) {
  const value = String(email).trim().toLowerCase();
  const local = value.endsWith('@philview.org') ? value.slice(0, -'@philview.org'.length) : value;
  return /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/.test(local) && !local.includes('..') ? `${local}@philview.org` : null;
}

function credentialsPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const envFile = path.join(ROOT, '.env.local');
  if (!fs.existsSync(envFile)) return null;
  const line = fs
    .readFileSync(envFile, 'utf8')
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .find((l) => l.startsWith('GOOGLE_APPLICATION_CREDENTIALS='));
  return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : null;
}

/** `name` is always one of the two constants below, never user input. */
function secret(name) {
  return execSync(`gcloud secrets versions access latest --secret=${name} --project=${PROJECT}`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function apphostingValue(variable) {
  const yaml = fs.readFileSync(path.join(ROOT, 'apphosting.yaml'), 'utf8');
  const match = yaml.match(new RegExp(`- variable: ${variable}\\s+value: ([^\\s]+)`));
  return match ? match[1] : null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = workAddress(args.email);
  if (!email) throw new Error('--email must be the part before @philview.org (letters, numbers, . _ -).');

  const credentials = credentialsPath();
  if (!credentials) throw new Error('Set GOOGLE_APPLICATION_CREDENTIALS, or add it to .env.local.');
  process.env.GOOGLE_APPLICATION_CREDENTIALS = credentials;

  const { createJiti } = require('jiti');
  const jiti = createJiti(__filename, { alias: { '@': path.join(ROOT, 'src') } });
  const { validateStaffAccountInput, createStaffAccount } = await jiti.import(path.join(ROOT, 'src/lib/staffAccountServer.ts'));
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const { getFirestore } = require('firebase-admin/firestore');

  const checked = validateStaffAccountInput({ name: args.name, email, forwardTo: args.forwardTo }, 'owner');
  if (!checked.ok) throw new Error(`${checked.error}. Give --name (2+ characters) and --forward-to (their own inbox, not @philview.org).`);
  if (!checked.input.forwardTo) throw new Error('--forward-to is required: the sign-in details and the work mail go there.');

  const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT });
  const taken = await getAuth(app)
    .getUserByEmail(email)
    .then(() => true)
    .catch((error) => (error.code === 'auth/user-not-found' ? false : Promise.reject(error)));
  if (taken) throw new Error(`${email} already has an account.`);

  console.log(`Owner account: ${checked.input.name} <${email}>, forwarding to a personal inbox.`);
  if (!args.apply) {
    console.log('DRY RUN: nothing was written. Re-run with --apply to create it.');
    return;
  }

  // The same keys production uses. Never printed.
  process.env.CLOUDFLARE_EMAIL_ROUTING_TOKEN = secret('CLOUDFLARE_EMAIL_ROUTING_TOKEN');
  process.env.RESEND_API_KEY = secret('RESEND_API_KEY');
  process.env.CLOUDFLARE_ACCOUNT_ID = apphostingValue('CLOUDFLARE_ACCOUNT_ID') ?? '';
  process.env.CLOUDFLARE_ZONE_ID = apphostingValue('CLOUDFLARE_ZONE_ID') ?? '';

  const created = await createStaffAccount(app, getFirestore(app), checked.input, new Date().toISOString(), 'create-owner');
  console.log(`Created: uid ${created.uid}.`);
  console.log(`Work mail forwarding: ${created.mailForward ?? 'not set up'}.`);
  console.log(
    created.credentialsMail?.state === 'sent'
      ? `Sign-in details emailed to ${created.credentialsMail.to}. They choose their own password at first sign-in.`
      : 'The sign-in email was NOT sent. Once their forwarding is confirmed, they use "Forgot password?" on the sign-in page.'
  );
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(error.message || error);
      process.exit(1);
    });
}

module.exports = { parseArgs, workAddress };
