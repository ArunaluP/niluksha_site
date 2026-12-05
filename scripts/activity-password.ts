/**
 * Makes the hash for the Activity Log password (the password itself is never stored).
 *   npm run activity-password -- "your password"
 * Put the printed line in .env.local (on your PC and on the server), then restart / Recycle.
 */
import { randomBytes, scryptSync } from "node:crypto";

const password = process.argv[2];
if (!password || password.length < 6) {
  console.error('Usage: npm run activity-password -- "password"   (at least 6 characters)');
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 32);
console.log(`ACTIVITY_LOG_PASSWORD_HASH=scrypt:${salt.toString("hex")}:${hash.toString("hex")}`);
