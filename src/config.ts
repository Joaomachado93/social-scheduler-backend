import dotenv from 'dotenv';
import { resolve, dirname, isAbsolute } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

dotenv.config({ path: resolve(__dirname, '../.env') });

const rawAppUrl = process.env.APP_URL || 'http://localhost:5173';
const appOrigins = rawAppUrl.split(',').map(s => s.trim()).filter(Boolean);

// Database URL resolution:
//   TURSO_DATABASE_URL set → remote libSQL (Turso), needs TURSO_AUTH_TOKEN
//   else → local file (libSQL file mode)
const tursoUrl = process.env.TURSO_DATABASE_URL || '';
const tursoToken = process.env.TURSO_AUTH_TOKEN || '';

let dbUrl: string;
let dbAuthToken: string | undefined;
if (tursoUrl) {
  dbUrl = tursoUrl;
  dbAuthToken = tursoToken;
} else {
  const rawDbPath = process.env.DB_PATH || '../data/scheduler.db';
  const resolved = isAbsolute(rawDbPath) ? rawDbPath : resolve(__dirname, rawDbPath);
  dbUrl = `file:${resolved}`;
}

export const config = {
  port: parseInt(process.env.PORT || '3001', 10),
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: appOrigins[0],
  appOrigins,
  apiUrl: process.env.API_URL || 'http://localhost:3001',

  meta: {
    appId: process.env.META_APP_ID || '',
    appSecret: process.env.META_APP_SECRET || '',
    redirectUri: process.env.META_REDIRECT_URI || 'http://localhost:3001/api/platforms/facebook/callback',
  },

  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3001/api/platforms/youtube/callback',
  },

  watermark: {
    position: process.env.WATERMARK_POSITION || 'southeast',
    opacity: parseFloat(process.env.WATERMARK_OPACITY || '0.7'),
    margin: parseInt(process.env.WATERMARK_MARGIN || '20', 10),
    scale: parseFloat(process.env.WATERMARK_SCALE || '0.15'),
  },

  paths: {
    uploads: resolve(__dirname, '../uploads'),
    watermark: resolve(__dirname, '../watermark/logo.png'),
  },

  db: {
    url: dbUrl,
    authToken: dbAuthToken,
    isRemote: Boolean(tursoUrl),
  },
};
