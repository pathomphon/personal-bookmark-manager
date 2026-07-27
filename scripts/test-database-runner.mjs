import { spawn } from 'node:child_process';
import { win32 } from 'node:path';
import {
  validateDockerLabels,
  validateTestDatabaseTarget,
} from './test-database-safety.mjs';

const COMPOSE_PROJECT = 'personal-bookmark-manager-e2e';
const TEST_SERVICE = 'postgres-test';
const TEST_CONTAINER = 'personal-bookmark-manager-e2e-postgres-test-1';
const MAX_DOCKER_LABEL_OUTPUT_BYTES = 4096;

function executeChild(
  command,
  args,
  { env, shell = false, captureStdoutBytes },
) {
  return new Promise((resolve, reject) => {
    const captureStdout = captureStdoutBytes !== undefined;
    const child = spawn(command, args, {
      env,
      shell,
      stdio: ['ignore', captureStdout ? 'pipe' : 'inherit', 'inherit'],
    });
    const stdoutChunks = [];
    let stdoutBytes = 0;
    let settled = false;

    child.stdout?.on('data', (chunk) => {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (stdoutBytes + bytes.byteLength > captureStdoutBytes) {
        settled = true;
        child.kill();
        reject(new Error('Rejected Docker label inspection output'));
        return;
      }

      stdoutBytes += bytes.byteLength;
      stdoutChunks.push(bytes);
    });
    child.once('error', (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    child.once('close', (code) => {
      if (!settled) {
        settled = true;
        resolve({
          code: code ?? 1,
          ...(captureStdout
            ? { stdout: Buffer.concat(stdoutChunks).toString('utf8') }
            : {}),
        });
      }
    });
  });
}

export function resolveNpmInvocation({
  platform = process.platform,
  execPath = process.execPath,
} = {}) {
  if (platform !== 'win32') {
    return { command: 'npm', argsPrefix: [] };
  }

  return {
    command: execPath,
    argsPrefix: [
      win32.join(
        win32.dirname(execPath),
        'node_modules',
        'npm',
        'bin',
        'npm-cli.js',
      ),
    ],
  };
}

export function normalizeNpmInvocation(command, args, runtime) {
  if (command !== 'npm') {
    return { command, args: [...args] };
  }

  const npm = resolveNpmInvocation(runtime);
  return { command: npm.command, args: [...npm.argsPrefix, ...args] };
}

function parseLabels(stdout) {
  if (
    typeof stdout !== 'string' ||
    Buffer.byteLength(stdout, 'utf8') > MAX_DOCKER_LABEL_OUTPUT_BYTES
  ) {
    throw new Error('Rejected Docker label inspection output');
  }

  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error('Rejected Docker labels');
  }
}

function childEnvironment(env) {
  const validatedTarget = validateTestDatabaseTarget(env);

  return {
    ...env,
    DATABASE_URL: validatedTarget.href,
  };
}

export async function runTestDatabaseSuite({
  env,
  suiteCommand,
  execute = executeChild,
  logger = console,
  npmRuntime,
}) {
  let startAttempted = false;
  let startExitCode;
  let startThrew = false;
  let suiteExitCode = 1;

  try {
    validateTestDatabaseTarget(env);
    startAttempted = true;
    let start;
    try {
      start = await execute(
        'docker',
        [
          'compose',
          '--project-name',
          COMPOSE_PROJECT,
          'up',
          '--detach',
          '--wait',
          TEST_SERVICE,
        ],
        { env, shell: false },
      );
    } catch (error) {
      startThrew = true;
      throw error;
    }

    startExitCode = start.code;
    if (start.code !== 0) {
      suiteExitCode = start.code;
    } else {
      const safeChildEnvironment = childEnvironment(env);
      const migrationCommand = normalizeNpmInvocation(
        'npm',
        ['run', 'prisma:migrate:deploy', '--workspace', 'backend'],
        npmRuntime,
      );
      const migration = await execute(
        migrationCommand.command,
        migrationCommand.args,
        { env: safeChildEnvironment, shell: false },
      );

      if (migration.code !== 0) {
        suiteExitCode = migration.code;
      } else {
        const normalizedSuiteCommand = normalizeNpmInvocation(
          suiteCommand.command,
          suiteCommand.args,
          npmRuntime,
        );
        const suite = await execute(
          normalizedSuiteCommand.command,
          normalizedSuiteCommand.args,
          { env: safeChildEnvironment, shell: false },
        );
        suiteExitCode = suite.code;
      }
    }
  } finally {
    if (startAttempted) {
      const preserveStartFailure =
        startThrew || (startExitCode !== undefined && startExitCode !== 0);
      let cleanupAuthorized = false;

      try {
        const inspection = await execute(
          'docker',
          [
            'inspect',
            '--format',
            '{{json .Config.Labels}}',
            TEST_CONTAINER,
          ],
          {
            env,
            shell: false,
            captureStdoutBytes: MAX_DOCKER_LABEL_OUTPUT_BYTES,
          },
        );

        if (inspection.code !== 0) {
          logger.error('Test database label inspection failed');
          if (!preserveStartFailure && suiteExitCode === 0) {
            suiteExitCode = 1;
          }
        } else {
          validateDockerLabels(parseLabels(inspection.stdout));
          validateTestDatabaseTarget(env);
          cleanupAuthorized = true;
        }
      } catch (error) {
        if (preserveStartFailure) {
          logger.error('Test database label validation failed');
        } else if (error instanceof Error && error.message.startsWith('Rejected')) {
          throw error;
        } else {
          logger.error('Test database label validation failed');
          if (suiteExitCode === 0) {
            suiteExitCode = 1;
          }
        }
      }

      if (cleanupAuthorized) {
        try {
          const cleanup = await execute(
            'docker',
            [
              'compose',
              '--project-name',
              COMPOSE_PROJECT,
              'down',
              '--volumes',
              '--remove-orphans',
            ],
            { env, shell: false },
          );

          if (cleanup.code !== 0) {
            logger.error('Test database cleanup failed');
          }
        } catch {
          logger.error('Test database cleanup failed');
        }
      }
    }
  }

  return suiteExitCode;
}
