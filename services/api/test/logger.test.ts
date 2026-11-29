import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/logger.js';

test('createLogger filters by level and supports pretty and json formats with child fields', () => {
  const entries: Array<{ level: string; line: string }> = [];
  const pretty = createLogger({
    level: 'info',
    format: 'pretty',
    defaultFields: { service: 'api' },
    write: (level, line) => entries.push({ level, line }),
  });

  pretty.debug('ignored');
  pretty.info('deploy.started', { deploymentId: 'abc12345', branch: 'main' });
  pretty.child({ deploymentId: 'xyz98765' }).warn('deploy.warn', { reason: 'slow build' });

  assert.equal(entries.length, 2);
  assert.match(entries[0]!.line, /INFO\s+deploy\.started service=api deploymentId=abc12345 branch=main/);
  assert.match(entries[1]!.line, /WARN\s+deploy\.warn service=api deploymentId=xyz98765 reason="slow build"/);

  const jsonLines: string[] = [];
  const jsonLogger = createLogger({
    level: 'debug',
    format: 'json',
    write: (_level, line) => jsonLines.push(line),
  });

  jsonLogger.child({ deploymentId: 'k3x9a2bz' }).info('deploy.step', { step: 'building', durationMs: 42 });
  const parsed = JSON.parse(jsonLines[0]!) as Record<string, unknown>;
  assert.equal(parsed.level, 'info');
  assert.equal(parsed.msg, 'deploy.step');
  assert.equal(parsed.deploymentId, 'k3x9a2bz');
  assert.equal(parsed.step, 'building');
  assert.equal(parsed.durationMs, 42);
  assert.ok(typeof parsed.ts === 'string');
});

test('loadConfig validates LOG_LEVEL and LOG_FORMAT', () => {
  const defaults = loadConfig({});
  assert.equal(defaults.logLevel, 'info');
  assert.equal(defaults.logFormat, 'pretty');

  const custom = loadConfig({ LOG_LEVEL: 'DEBUG', LOG_FORMAT: 'JSON' });
  assert.equal(custom.logLevel, 'debug');
  assert.equal(custom.logFormat, 'json');

  assert.throws(() => loadConfig({ LOG_LEVEL: 'verbose' }), /LOG_LEVEL/);
  assert.throws(() => loadConfig({ LOG_FORMAT: 'yaml' }), /LOG_FORMAT/);
});
