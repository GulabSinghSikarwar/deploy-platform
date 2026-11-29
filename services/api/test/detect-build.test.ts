import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnCommand } from '../src/build.js';
import {
  assertBuildScript,
  detectOutputDir,
  detectPackageManager,
  readPackageJson,
} from '../src/detect.js';

async function withTempDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'deploy-api-test-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('detectPackageManager chooses pnpm, yarn, or npm based on lockfile', async () => {
  await withTempDir(async (dir) => {
    assert.equal(await detectPackageManager(dir), 'npm');

    await writeFile(path.join(dir, 'yarn.lock'), '');
    assert.equal(await detectPackageManager(dir), 'yarn');

    await writeFile(path.join(dir, 'pnpm-lock.yaml'), '');
    assert.equal(await detectPackageManager(dir), 'pnpm');
  });
});

test('detectOutputDir checks dist, build, out in priority order', async () => {
  await withTempDir(async (dir) => {
    await assert.rejects(
      () => detectOutputDir(dir),
      /Build finished but no dist\/build\/out folder was found\./,
    );

    await mkdir(path.join(dir, 'out'));
    assert.equal(await detectOutputDir(dir), path.join(dir, 'out'));

    await mkdir(path.join(dir, 'build'));
    assert.equal(await detectOutputDir(dir), path.join(dir, 'build'));

    await mkdir(path.join(dir, 'dist'));
    assert.equal(await detectOutputDir(dir), path.join(dir, 'dist'));
  });
});

test('readPackageJson and assertBuildScript validate package.json and build script', async () => {
  await withTempDir(async (dir) => {
    await assert.rejects(() => readPackageJson(dir), /No package\.json found/);

    await writeFile(path.join(dir, 'package.json'), '{invalid');
    await assert.rejects(() => readPackageJson(dir), /not valid JSON/);

    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'app' }));
    const pkg = await readPackageJson(dir);
    assert.throws(() => assertBuildScript(pkg), /does not define a build script/);

    assertBuildScript({ scripts: { build: 'vite build' } });
  });
});

test('spawnCommand strips NODE_ENV and terminates hung process trees on timeout', async () => {
  await withTempDir(async (dir) => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = await spawnCommand({
        command: process.execPath,
        args: ['-e', 'console.log(process.env.NODE_ENV ?? "unset")'],
        cwd: dir,
        timeoutMs: 5_000,
      });
      assert.equal(res.exitCode, 0);
      assert.deepEqual(res.tailLines, ['unset']);
    } finally {
      if (prevNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevNodeEnv;
      }
    }

    await assert.rejects(
      () =>
        spawnCommand({
          command: process.execPath,
          args: ['-e', 'setInterval(() => {}, 1000)'],
          cwd: dir,
          timeoutMs: 150,
        }),
      /timed out/,
    );
  });
});
