import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { buildDeploymentUrl, loadConfig, type AppConfig } from './config.js';
import { runDeployPipeline, type RunDeployPipelineParams } from './deploy.js';
import { createLogger, type Logger } from './logger.js';
import { deploymentStore, type DeploymentStore } from './store.js';
import { ValidationError, validateBranch, validateRepoUrl } from './validate.js';

export interface CreateAppOptions {
  config?: AppConfig;
  store?: DeploymentStore;
  logger?: Logger;
  runPipeline?: (params: RunDeployPipelineParams) => Promise<void>;
}

const REQUEST_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

function resolveRequestId(headerValue: string | string[] | undefined): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (candidate && REQUEST_ID_REGEX.test(candidate)) {
    return candidate;
  }
  return randomUUID();
}

/**
 * Builds the Express application with Stage 1 routes, request tracking, and global error handling.
 */
export function createApp(options: CreateAppOptions = {}): Express {
  const config = options.config ?? loadConfig();
  const store = options.store ?? deploymentStore;
  const logger =
    options.logger ?? createLogger({ level: config.logLevel, format: config.logFormat });
  const runPipeline = options.runPipeline ?? runDeployPipeline;

  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    const reqId = resolveRequestId(req.headers['x-request-id']);
    const startedAt = Date.now();
    res.locals.reqId = reqId;
    res.setHeader('X-Request-Id', reqId);

    res.on('finish', () => {
      const durationMs = Date.now() - startedAt;
      const fields = {
        reqId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs,
        deploymentId: res.locals.deploymentId as string | undefined,
      };

      if (req.path === '/healthz' && res.statusCode < 400) {
        logger.debug('http.request', fields);
      } else if (res.statusCode >= 500) {
        logger.error('http.request', fields);
      } else if (res.statusCode >= 400) {
        logger.warn('http.request', fields);
      } else {
        logger.info('http.request', fields);
      }
    });

    next();
  });

  app.use(cors());
  app.use(express.json({ limit: '64kb' }));

  app.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.post('/deploy', (req, res) => {
    const reqId = res.locals.reqId as string;
    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};

    const repoUrl = validateRepoUrl(body.repoUrl);
    const branch = validateBranch(body.branch);

    if (!store.tryAcquireBuildSlot(config.maxConcurrentBuilds)) {
      logger.warn('deploy.rejected', {
        reqId,
        reason: 'too_many_builds',
        activeBuilds: store.getActiveBuildCount(),
        maxConcurrentBuilds: config.maxConcurrentBuilds,
      });
      res.status(429).json({
        error: 'too_many_builds',
        message: 'Maximum concurrent builds reached. Please try again later.',
      });
      return;
    }

    let id: string;
    let url: string;
    try {
      id = store.generateId();
      url = buildDeploymentUrl(id, config);
      store.create({
        id,
        repoUrl,
        branch: branch ?? null,
        url,
      });
    } catch (err) {
      store.releaseBuildSlot();
      throw err;
    }

    res.locals.deploymentId = id;
    logger.info('deploy.accepted', {
      reqId,
      deploymentId: id,
      repoUrl,
      branch: branch ?? 'default',
      url,
    });

    void runPipeline({ id, repoUrl, branch, config, store, logger }).catch((err) => {
      logger.error('deploy.unexpected_error', {
        deploymentId: id,
        error: err instanceof Error ? err.message : String(err),
      });
    });

    res.status(202).json({
      id,
      status: 'building',
      url,
    });
  });

  app.get('/deployments/:id', (req, res) => {
    res.locals.deploymentId = req.params.id;
    const deployment = store.get(req.params.id);
    if (!deployment) {
      res.status(404).json({
        error: 'not_found',
        message: 'Deployment not found',
      });
      return;
    }
    res.status(200).json(deployment);
  });

  app.use((_req, res) => {
    res.status(404).json({
      error: 'not_found',
      message: 'Route not found',
    });
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    const reqId = res.locals.reqId as string | undefined;

    if (err instanceof ValidationError) {
      logger.warn('http.validation_error', {
        reqId,
        code: err.code,
        message: err.message,
      });
      res.status(err.statusCode).json({
        error: err.code,
        message: err.message,
      });
      return;
    }

    if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
      logger.warn('http.invalid_json', { reqId });
      res.status(400).json({
        error: 'invalid_json',
        message: 'Request body must be valid JSON',
      });
      return;
    }

    logger.error('http.unhandled_error', {
      reqId,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    res.status(500).json({
      error: 'internal_error',
      message: 'Internal server error',
    });
  };

  app.use(errorHandler);

  return app;
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel, format: config.logFormat });
  const app = createApp({ config, logger });

  const server = app.listen(config.apiPort, () => {
    logger.info('server.started', {
      port: config.apiPort,
      baseDomain: config.baseDomain,
      requestHandlerPort: config.requestHandlerPort,
      outputsDir: config.outputsDir,
      reposDir: config.reposDir,
      buildTimeoutSeconds: config.buildTimeoutSeconds,
      maxConcurrentBuilds: config.maxConcurrentBuilds,
      logLevel: config.logLevel,
      logFormat: config.logFormat,
    });
  });

  const shutdown = (signal: string) => {
    logger.info('server.shutting_down', { signal });
    server.close(() => {
      logger.info('server.stopped');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}
