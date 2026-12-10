import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import webPush from 'web-push';

const [destination, contact] = process.argv.slice(2);
if (!destination || !(contact?.startsWith('mailto:') || contact?.startsWith('https://'))) {
    throw Error('Usage: npm run keys -- <untracked-secret-json-path> <mailto: contact or https:// app URL>');
}
const keys = webPush.generateVAPIDKeys();
await writeFile(destination, JSON.stringify({
    PILLON_SETUP_KEY: randomBytes(24).toString('base64url'),
    VAPID_PUBLIC_KEY: keys.publicKey,
    VAPID_PRIVATE_KEY: keys.privateKey,
    VAPID_SUBJECT: contact,
}, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.log('Wrote a new secret file. Keep it outside the Git repository.');
