import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { config } from '../config.js';
import * as schema from './schema.js';
import { mkdirSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// For local file DBs, make sure the data dir exists. libsql file URLs look like
// "file:/abs/path/scheduler.db" — strip the prefix to get the plain path.
if (config.db.url.startsWith('file:')) {
  const filePath = config.db.url.slice('file:'.length);
  mkdirSync(dirname(filePath), { recursive: true });
}

const client = createClient({
  url: config.db.url,
  authToken: config.db.authToken,
});

export const db = drizzle(client, { schema });

// Skip migrations in test runs — tests spin up their own in-memory DBs
// and importing this module from multiple workers would race on the shared file.
if (!process.env.VITEST) {
  try {
    await migrate(db, { migrationsFolder: resolve(__dirname, './migrations') });
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}
