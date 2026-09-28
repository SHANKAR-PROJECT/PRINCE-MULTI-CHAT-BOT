import 'dotenv/config';
import { auth } from '../src/server/lib/better-auth.lib.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function ensureDbDir(): void {
  const dbType = process.env['DATABASE_TYPE'];
  if (dbType === 'json' || dbType === 'prisma-sqlite' || dbType === undefined) {
    const dbDir = path.resolve(__dirname, '../../database/database');
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
      console.log(`📁 Created database directory: ${dbDir}`);
    }
  }
}

const ADMIN_EMAIL = 'admin@pikabot.local';
const ADMIN_NAME = 'Prince Malhotra';
const ADMIN_PASSWORD = process.env['ADMIN_PASSWORD'];
if (!ADMIN_PASSWORD) {
  console.error('Set ADMIN_PASSWORD through a secret before running the admin seed script.');
  process.exit(1);
}

ensureDbDir();

// Try to sign in first — if credentials work the account already exists with the right password
let alreadyExists = false;
try {
  const signInResult = await auth.api.signInEmail({
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  if (signInResult?.user) {
    alreadyExists = true;
    console.log('✅ Admin account already exists with the correct password.');
    console.log('   Email   :', ADMIN_EMAIL);
    process.exit(0);
  }
} catch {
  // Sign-in failed — account may not exist yet, fall through to create
}

if (!alreadyExists) {
  try {
    const result = await auth.api.createUser({
      body: {
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
        name: ADMIN_NAME,
        role: 'admin',
      },
    });
    console.log('✅ Admin account created successfully!');
    console.log('   Name    :', result.user.name);
    console.log('   Email   :', result.user.email);
    console.log('   Role    :', result.user.role);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('duplicate')) {
      console.log('ℹ️  Admin account already exists — password unchanged.');
      console.log('   Email   :', ADMIN_EMAIL);
    } else {
      console.error('❌ Failed to create admin:', msg);
      process.exit(1);
    }
  }
}
