import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import type { AppConfig } from '../src/config.js';
import { runDeployPipeline } from '../src/deploy.js';
import { cloneRepo } from '../src/git.js';
import { createApp } from '../src/index.js';
import { createLogger } from '../src/logger.js';
import { DeploymentStore } from '../src/store.js';

const execFileAsync = promisify(execFile);

async function createLocalGitRepo(
  baseDir: string,
  name: string,
  files: Record<string, string>,
): Promise<string> {
  const repoDir = path.join(baseDir, name);
  await execFileAsync('git', ['init', '-b', 'main', repoDir]);
  await execFileAsync('git', ['-C', repoDir, 'config', 'user.email', 'test@example.com']);
  await execFileAsync('git', ['-C', repoDir, 'config', 'user.name', 'Test User']);

  for (const [relPath, content] of Object.entries(files)) {
    await writeFile(path.join(repoDir, relPath), content);
  }

  await execFileAsync('git', ['-C', repoDir, 'add', '.']);
  await execFileAsync('git', ['-C', repoDir, 'commit', '-m', 'init']);
  return repoDir;
}

async function startTestServer(
  app: ReturnType<typeof createApp>,
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = await new Promise<Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to obtain server port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

async function pollUntilSettled(baseUrl: string, id: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 100; i += 1) {
    const res = await fetch(`${baseUrl}/deployments/${id}`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    if (body.status === 'live' || body.status === 'failed') {
      return body;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Deployment ${id} did not settle in time`);
}

test('HTTP endpoints handle healthz, validation errors, 404, and 429 concurrency limit', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'deploy-http-test-'));
  const config: AppConfig = {
    apiPort: 0,
    baseDomain: 'localhost',
    requestHandlerPort: 3001,
    outputsDir: path.join(tmpDir, 'outputs'),
    reposDir: path.join(tmpDir, 'repos'),
    buildTimeoutSeconds: 60,
    maxConcurrentBuilds: 1,
  };
  const store = new DeploymentStore();

  let releasePending!: () => void;
  const pendingGate = new Promise<void>((resolve) => {
    releasePending = resolve;
  });

  const app = createApp({
    config,
    store,
    logger: createLogger({ level: 'silent' }),
    runPipeline: async ({ id }) => {
      await pendingGate;
      store.update(id, { status: 'live', step: 'done', finishedAt: new Date().toISOString() });
      store.releaseBuildSlot();
    },
  });

  const srv = await startTestServer(app);
  try {
    const health = await fetch(`${srv.baseUrl}/healthz`, {
      headers: { 'x-request-id': 'req-health-1' },
    });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-request-id'), 'req-health-1');
    assert.deepEqual(await health.json(), { status: 'ok' });

    const notFound = await fetch(`${srv.baseUrl}/deployments/unknown1`);
    assert.equal(notFound.status, 404);
    assert.equal(((await notFound.json()) as { error: string }).error, 'not_found');

    const badJson = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{bad',
    });
    assert.equal(badJson.status, 400);
    assert.equal(((await badJson.json()) as { error: string }).error, 'invalid_json');

    const badUrl = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoUrl: 'file:///etc' }),
    });
    assert.equal(badUrl.status, 400);
    assert.equal(((await badUrl.json()) as { error: string }).error, 'invalid_repo_url');

    const badBranch = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoUrl: 'https://github.com/you/test-app', branch: '-evil' }),
    });
    assert.equal(badBranch.status, 400);
    assert.equal(((await badBranch.json()) as { error: string }).error, 'invalid_branch');

    const first = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoUrl: 'https://github.com/you/test-app', branch: 'main' }),
    });
    assert.equal(first.status, 202);
    const firstBody = (await first.json()) as { id: string; status: string; url: string };
    assert.match(firstBody.id, /^[a-z0-9]{8}$/);
    assert.equal(firstBody.status, 'building');
    assert.equal(firstBody.url, `http://${firstBody.id}.localhost:3001`);

    const second = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoUrl: 'https://github.com/you/test-app' }),
    });
    assert.equal(second.status, 429);
    assert.equal(((await second.json()) as { error: string }).error, 'too_many_builds');

    releasePending();
    const settled = await pollUntilSettled(srv.baseUrl, firstBody.id);
    assert.equal(settled.status, 'live');
    assert.equal(settled.step, 'done');
    assert.equal(store.getActiveBuildCount(), 0);
  } finally {
    releasePending();
    await srv.close();
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('End-to-end pipeline builds local git repo, publishes output, cleans up, and reports failure cases', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'deploy-e2e-test-'));
  const config: AppConfig = {
    apiPort: 0,
    baseDomain: 'localhost',
    requestHandlerPort: 3001,
    outputsDir: path.join(tmpDir, 'outputs'),
    reposDir: path.join(tmpDir, 'repos'),
    buildTimeoutSeconds: 30,
    maxConcurrentBuilds: 1,
  };

  const successRepo = await createLocalGitRepo(tmpDir, 'success-repo', {
    'package.json': JSON.stringify({
      name: 'sample-vite-app',
      scripts: {
        build: `node -e "const fs=require('fs');fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/index.html','<h1>Live!</h1>')"`,
      },
    }),
  });

  const failBuildRepo = await createLocalGitRepo(tmpDir, 'fail-build-repo', {
    'package.json': JSON.stringify({
      name: 'failing-app',
      scripts: {
        build: 'node -e "process.exit(1)"',
      },
    }),
  });

  const noBuildScriptRepo = await createLocalGitRepo(tmpDir, 'no-build-repo', {
    'package.json': JSON.stringify({
      name: 'no-build-app',
      scripts: { test: 'echo ok' },
    }),
  });

  const noOutputRepo = await createLocalGitRepo(tmpDir, 'no-output-repo', {
    'package.json': JSON.stringify({
      name: 'no-output-app',
      scripts: {
        build: `node -e "const fs=require('fs');fs.mkdirSync('public',{recursive:true})"`,
      },
    }),
  });

  const repoMap: Record<string, string> = {
    'https://github.com/you/success-app': successRepo,
    'https://github.com/you/fail-build': failBuildRepo,
    'https://github.com/you/no-build': noBuildScriptRepo,
    'https://github.com/you/no-output': noOutputRepo,
  };

  const logEvents: Array<Record<string, unknown>> = [];
  const logger = createLogger({
    level: 'info',
    format: 'json',
    write: (_level, line) => logEvents.push(JSON.parse(line) as Record<string, unknown>),
  });

  const store = new DeploymentStore();
  const app = createApp({
    config,
    store,
    logger,
    runPipeline: (params) =>
      runDeployPipeline({
        ...params,
        deps: {
          cloneRepo: async (opts) => {
            const localPath = repoMap[opts.repoUrl];
            assert.ok(localPath, `Missing mock mapping for ${opts.repoUrl}`);
            await cloneRepo({ ...opts, repoUrl: localPath });
          },
        },
      }),
  });

  const srv = await startTestServer(app);
  try {
    // 1. Successful build
    const deployRes = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoUrl: 'https://github.com/you/success-app', branch: 'main' }),
    });
    assert.equal(deployRes.status, 202);
    assert.ok(deployRes.headers.get('x-request-id'));
    const { id } = (await deployRes.json()) as { id: string };

    const live = await pollUntilSettled(srv.baseUrl, id);
    assert.equal(live.status, 'live');
    assert.equal(live.step, 'done');
    assert.equal(live.error, null);
    assert.equal(live.url, `http://${id}.localhost:3001`);
    assert.ok(typeof live.finishedAt === 'string');

    assert.ok(
      logEvents.some((e) => e.msg === 'deploy.started' && e.deploymentId === id),
      'Expected deploy.started log event',
    );
    assert.ok(
      logEvents.some((e) => e.msg === 'deploy.live' && e.deploymentId === id),
      'Expected deploy.live log event',
    );

    const indexHtml = await readFile(path.join(config.outputsDir, id, 'index.html'), 'utf8');
    assert.equal(indexHtml, '<h1>Live!</h1>');
    assert.equal(existsSync(path.join(config.reposDir, id)), false);
    assert.equal(store.getActiveBuildCount(), 0);

    // 2. Failing build script
    const failRes = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoUrl: 'https://github.com/you/fail-build' }),
    });
    const { id: failId } = (await failRes.json()) as { id: string };
    const failed = await pollUntilSettled(srv.baseUrl, failId);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.step, 'building');
    assert.equal(failed.url, null);
    assert.equal(failed.error, 'Build finished with exit code 1');
    assert.equal(existsSync(path.join(config.reposDir, failId)), false);

    // 3. Missing build script
    const noBuildRes = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoUrl: 'https://github.com/you/no-build' }),
    });
    const { id: noBuildId } = (await noBuildRes.json()) as { id: string };
    const noBuild = await pollUntilSettled(srv.baseUrl, noBuildId);
    assert.equal(noBuild.status, 'failed');
    assert.equal(noBuild.step, 'building');
    assert.match(String(noBuild.error), /does not define a build script/);

    // 4. Missing output folder
    const noOutRes = await fetch(`${srv.baseUrl}/deploy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoUrl: 'https://github.com/you/no-output' }),
    });
    const { id: noOutId } = (await noOutRes.json()) as { id: string };
    const noOut = await pollUntilSettled(srv.baseUrl, noOutId);
    assert.equal(noOut.status, 'failed');
    assert.equal(noOut.step, 'publishing');
    assert.equal(noOut.error, 'Build finished but no dist/build/out folder was found.');
  } finally {
    await srv.close();
    await rm(tmpDir, { recursive: true, force: true });
  }
});
