import { spawn } from 'node:child_process';
import { win32 } from 'node:path';
import {
  validateDockerLabels,
  validateTestDatabaseTarget,
} from './test-database-safety.mjs';

const COMPOSE_PROJECT = 'personal-bookmark-manager-e2e';
const TEST_SERVICE = 'postgres-test';
const TEST_CONTAINER = 'personal-bookmark-manager-e2e-postgres-test-1';

function executeChild(command, args, { env, shell = false }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env,
      shell,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let stdout = '';

    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.once('error', reject);
    child.once('close', (code) => {
      resolve({ code: code ?? 1, stdout });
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
  if (typeof stdout !== 'string') {
    throw new Error('Rejected Docker labels');
  }

  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error('Rejected Docker labels');
  }
}

function childEnvironment(env) {
  validateTestDatabaseTarget(env);

  return {
    ...env,
    DATABASE_URL: env.E2E_DATABASE_URL,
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
          { env, shell: false },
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
