import express, { Express, Request, Response, NextFunction, RequestHandler } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import Redis from 'ioredis';
import path from 'path';
import { ACPProtocol } from './protocol/acp-parser';
import { SessionManager } from './protocol/session-manager';
import { chatRouter } from './routes/chat.route';
import { authRouter } from './routes/auth.route';
import { configRouter } from './routes/config.route';
import { healthRouter } from './routes/health.route';
import { reportRouter } from './routes/report.route';
import { routeConfigRouter } from './routes/route-config.route';
import { mediaRouter } from './routes/media.route';
import { contentRouter } from './routes/content.route';
import { medicalRecordRouter } from './routes/medical-record.route';
import { authenticateRequest } from './middleware/auth.middleware';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const repoRoot = path.resolve(__dirname, '../..');

const acpProtocol = new ACPProtocol(process.env.ACP_VERSION || '1.0');

let sessionManager: SessionManager;

type StaticAsset = {
  route: string;
  file: string;
  aliases?: string[];
};

const frontendAssets: StaticAsset[] = [
  { route: '/chat.html', file: 'chat.html', aliases: ['/chat'] },
  { route: '/styles/common.css', file: 'styles/common.css' },
  { route: '/scripts/auth-client.js', file: 'scripts/auth-client.js' },
  { route: '/data/recipes.js', file: 'data/recipes.js' },
  { route: '/pages/login/index.html', file: 'pages/login/index.html', aliases: ['/login', '/pages/login'] },
  { route: '/pages/health-profile/index.html', file: 'pages/health-profile/index.html', aliases: ['/health-profile', '/pages/health-profile'] },
  { route: '/pages/medical-records/index.html', file: 'pages/medical-records/index.html', aliases: ['/medical-records', '/pages/medical-records'] },
  { route: '/pages/medical-records/create.html', file: 'pages/medical-records/create.html', aliases: ['/medical-records/create', '/pages/medical-records/create'] },
  { route: '/pages/medical-records/detail.html', file: 'pages/medical-records/detail.html', aliases: ['/medical-records/detail', '/pages/medical-records/detail'] },
  { route: '/pages/profile/index.html', file: 'pages/profile/index.html', aliases: ['/profile', '/pages/profile'] },
  { route: '/pages/recipe/list.html', file: 'pages/recipe/list.html', aliases: ['/recipe', '/pages/recipe', '/recipe/list'] },
  { route: '/pages/exercise/list.html', file: 'pages/exercise/list.html', aliases: ['/exercise', '/pages/exercise', '/exercise/list'] },
  { route: '/pages/report-analysis/index.html', file: 'pages/report-analysis/index.html', aliases: ['/report-analysis', '/pages/report-analysis'] },
];

function sendStaticFile(rootDir: string, relativePath: string): RequestHandler {
  const absolutePath = path.join(rootDir, relativePath);

  return (_req: Request, res: Response, next: NextFunction) => {
    res.sendFile(absolutePath, err => {
      if (err) {
        next(err);
      }
    });
  };
}

export function configureStaticAssets(app: Express, rootDir: string = repoRoot): void {
  frontendAssets.forEach(asset => {
    const handler = sendStaticFile(rootDir, asset.file);
    const routes = [asset.route, ...(asset.aliases || [])];

    routes.forEach(route => {
      app.get(route, handler);
    });
  });
}

async function initServer() {
  let redis: Redis | null = null;
  
  try {
    redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      lazyConnect: true,
    });
    await redis.connect();
    console.log('✅ Redis connected');
  } catch (e) {
    console.log('⚠️ Redis not available, using in-memory sessions');
    redis = null;
  }

  sessionManager = new SessionManager(
    redis,
    parseInt(process.env.ACP_SESSION_EXPIRE_MINUTES || '30')
  );

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "'unsafe-hashes'", "https://cdn.jsdelivr.net"],
        scriptSrcAttr: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:", "https://i0.hdslb.com", "https://i1.hdslb.com", "https://i2.hdslb.com", "https://i3.hdslb.com", "https://i4.hdslb.com"],
        connectSrc: ["'self'", "https://cdn.jsdelivr.net"],
        frameSrc: ["'self'", "https://player.bilibili.com", "https://www.bilibili.com"],
        "upgrade-insecure-requests": null,
      },
    },
    strictTransportSecurity: false,
  }));
  app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Origin'],
  }));
  app.use(express.json({ limit: '10mb' }));

  app.get('/', (req: Request, res: Response) => {
    res.redirect('/chat.html');
  });
  
  configureStaticAssets(app);
  app.use(authenticateRequest);

  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { acpProtocol: ACPProtocol }).acpProtocol = acpProtocol;
    (req as Request & { sessionManager: SessionManager }).sessionManager = sessionManager;
    next();
  });

  app.use('/acp/auth', authRouter);
  app.use('/acp/chat', chatRouter);
  app.use('/acp/config', configRouter);
  app.use('/acp/health', healthRouter);
  app.use('/acp/report', reportRouter);
  app.use('/acp/routes', routeConfigRouter);
  app.use('/acp/media', mediaRouter);
  app.use('/acp/content', contentRouter);
  app.use('/acp/medical-records', medicalRecordRouter);

  app.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    console.error('Error:', err.message);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  });

  app.listen(PORT, () => {
    console.log(`✅ ACP Gateway running on http://localhost:${PORT}`);
    console.log(`📖 Scenes: http://localhost:${PORT}/acp/config/scenes`);
    console.log(`📖 Quick Questions: http://localhost:${PORT}/acp/config/quick-questions`);
    console.log(`💬 Chat: POST http://localhost:${PORT}/acp/chat`);
  });
}

if (require.main === module) {
  initServer();
}

export { acpProtocol, sessionManager };
