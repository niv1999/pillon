import { randomBytes, randomInt } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import webPush from 'web-push';

const [destination, contact] = process.argv.slice(2);
if (!destination || !(contact?.startsWith('mailto:') || contact?.startsWith('https://'))) {
    throw Error('Usage: npm run keys -- <untracked-secret-json-path> <mailto: contact or https:// app URL>');
}
const keys = webPush.generateVAPIDKeys();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const setupCode = () => Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join('');
const ownerCode = setupCode();
let testCode = setupCode();
while (testCode === ownerCode) testCode = setupCode();
await writeFile(destination, JSON.stringify({
    PILLON_SETUP_KEY: randomBytes(24).toString('base64url'),
    PILLON_SETUP_CODE: ownerCode,
    PILLON_TEST_KEY: randomBytes(24).toString('base64url'),
    PILLON_TEST_CODE: testCode,
    VAPID_PUBLIC_KEY: keys.publicKey,
    VAPID_PRIVATE_KEY: keys.privateKey,
    VAPID_SUBJECT: contact,
}, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.log('Wrote a new secret file. Keep it outside the Git repository.');
