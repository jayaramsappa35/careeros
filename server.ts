import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { apiRouter } from './src/server/routes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);

const DEFAULT_ALLOWED_EXACT_ORIGINS = new Set([
  'https://careeros-umber-seven.vercel.app',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost',
]);

for (const envVal of [process.env.APP_URL, process.env.CORS_ALLOWED_ORIGINS]) {
  if (!envVal) continue;
  for (const raw of envVal.split(',')) {
    const trimmed = raw.trim().replace(/\/+$/, '');
    if (trimmed) DEFAULT_ALLOWED_EXACT_ORIGINS.add(trimmed);
  }
}

function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (DEFAULT_ALLOWED_EXACT_ORIGINS.has(normalized)) return true;
  try {
    const url = new URL(normalized);
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'capacitor:';
    }
    if (
      url.protocol === 'https:' &&
      url.hostname.endsWith('.run.app') &&
      (url.hostname.startsWith('ais-dev-') || url.hostname.startsWith('ais-pre-'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    callback(null, isAllowedCorsOrigin(origin));
  },
  credentials: false,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type', 'X-CareerOS-Session', 'X-CareerOS-Tracker-Token', 'X-Requested-With', 'Accept'],
  exposedHeaders: ['X-CareerOS-Source'],
  optionsSuccessStatus: 204,
  maxAge: 86400,
};

app.use((_req, res, next) => {
  res.setHeader('Vary', 'Origin');
  next();
});
app.options('*', cors(corsOptions));
app.use(cors(corsOptions));

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: false,
  }),
);
app.use(
  express.json({
    limit: '8mb',
    verify: (req, _res, buf) => {
      (req as { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === 'OPTIONS',
  message: { error: 'Too many requests. Please slow down briefly.' },
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === 'OPTIONS',
  message: { error: 'AI rate limit reached. Please wait a minute before trying again.' },
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'careeros' });
});

app.use('/api/v1/ai', aiLimiter);
app.use('/api/v1', apiLimiter, apiRouter);

const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CareerOS server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CareerOS server:', err);
  process.exit(1);
});
