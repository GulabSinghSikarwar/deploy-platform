import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDeploymentUrl, loadConfig } from '../src/config.js';
import { ValidationError, validateBranch, validateRepoUrl } from '../src/validate.js';

test('validateRepoUrl accepts valid GitHub HTTPS URLs and normalizes them', () => {
  assert.equal(
    validateRepoUrl('https://github.com/octocat/hello-world'),
    'https://github.com/octocat/hello-world',
  );
  assert.equal(
    validateRepoUrl('https://github.com/my-org/my_app.v2.git'),
    'https://github.com/my-org/my_app.v2',
  );
  assert.equal(
    validateRepoUrl('  https://github.com/you/test-app/  '),
    'https://github.com/you/test-app',
  );
});

test('validateRepoUrl rejects non-GitHub, non-HTTPS, and malformed URLs', () => {
  const invalidUrls = [
    undefined,
    null,
    '',
    '   ',
    123,
    'file:///etc/passwd',
    'http://github.com/you/test-app',
    'ssh://git@github.com/you/test-app.git',
    'git@github.com:you/test-app.git',
    'https://gitlab.com/you/test-app',
    'https://user:pass@github.com/you/test-app',
    'https://github.com:8443/you/test-app',
    'https://github.com/you/test-app?tab=readme',
    'https://github.com/you/test-app#section',
    'https://github.com/you',
    'https://github.com/you/test-app/tree/main',
    'https://github.com/-bad/test-app',
    'https://github.com/you/-bad-repo',
    'https://github.com/you/..',
  ];

  for (const input of invalidUrls) {
    assert.throws(
      () => validateRepoUrl(input),
      (err: unknown) => err instanceof ValidationError && err.code === 'invalid_repo_url',
      `Expected invalid_repo_url for ${String(input)}`,
    );
  }
});

test('validateBranch accepts valid branch names and rejects unsafe ones', () => {
  assert.equal(validateBranch(undefined), undefined);
  assert.equal(validateBranch('main'), 'main');
  assert.equal(validateBranch('feature/stage-1_api.v2'), 'feature/stage-1_api.v2');

  const invalidBranches = [
    '',
    null,
    123,
    '-uexec=id',
    '--upload-pack=evil',
    '.hidden',
    '/leading-slash',
    'feat/../main',
    'feat//main',
    'feat@{0}',
    'trailing/',
    'trailing.',
    'branch.lock',
    'has space',
  ];

  for (const input of invalidBranches) {
    assert.throws(
      () => validateBranch(input),
      (err: unknown) => err instanceof ValidationError && err.code === 'invalid_branch',
      `Expected invalid_branch for ${String(input)}`,
    );
  }
});

test('loadConfig provides Stage 1 defaults and fails fast on invalid values', () => {
  const defaults = loadConfig({});
  assert.equal(defaults.apiPort, 3000);
  assert.equal(defaults.baseDomain, 'localhost');
  assert.equal(defaults.requestHandlerPort, 3001);
  assert.equal(defaults.buildTimeoutSeconds, 600);
  assert.equal(defaults.maxConcurrentBuilds, 1);

  assert.equal(
    buildDeploymentUrl('k3x9a2bz', defaults),
    'http://k3x9a2bz.localhost:3001',
  );
  assert.equal(
    buildDeploymentUrl('k3x9a2bz', { baseDomain: 'example.com', requestHandlerPort: 443 }),
    'https://k3x9a2bz.example.com',
  );

  assert.throws(() => loadConfig({ API_PORT: 'not-a-port' }), /API_PORT/);
  assert.throws(() => loadConfig({ MAX_CONCURRENT_BUILDS: '0' }), /MAX_CONCURRENT_BUILDS/);
  assert.throws(() => loadConfig({ BASE_DOMAIN: 'http://localhost' }), /BASE_DOMAIN/);
});
