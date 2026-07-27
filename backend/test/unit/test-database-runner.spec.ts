import { describe, expect, it } from 'vitest';
import {
  validateDockerLabels,
  validateTestDatabaseTarget,
} from '../../../scripts/test-database-safety.mjs';
import {
  normalizeNpmInvocation,
  resolveNpmInvocation,
  runTestDatabaseSuite,
} from '../../../scripts/test-database-runner.mjs';

const approvedEnvironment = {
  NODE_ENV: 'test',
  ALLOW_TEST_DATABASE_RESET: 'true',
  E2E_DATABASE_URL:
    'postgresql://bookmark_test:bookmark_test@127.0.0.1:55432/bookmark_manager_e2e',
};

const approvedLabels = {
  'com.docker.compose.project': 'personal-bookmark-manager-e2e',
  'com.docker.compose.service': 'postgres-test',
};

const e2eSuite = {
  command: 'npm',
  args: ['run', 'test:e2e:raw', '--workspace', 'backend'],
};

interface Invocation {
  readonly command: string;
  readonly args: readonly string[];
  readonly env?: Record<string, string | undefined>;
  readonly shell?: false;
  readonly captureStdoutBytes?: number;
}

interface CommandResult {
  readonly code: number;
  readonly stdout?: string;
}

type FakeStep = CommandResult | Error;

function createFakeExecutor(steps: readonly FakeStep[]) {
  const calls: Invocation[] = [];

  return {
    calls,
    execute: async (
      command: string,
      args: readonly string[],
      options: {
        readonly env?: Record<string, string | undefined>;
        readonly shell?: false;
        readonly captureStdoutBytes?: number;
      },
    ): Promise<CommandResult> => {
      calls.push({
        command,
        args,
        env: options.env,
        shell: options.shell,
        captureStdoutBytes: options.captureStdoutBytes,
      });
      const step = steps[calls.length - 1];

      if (step instanceof Error) {
        throw step;
      }

      if (step === undefined) {
        throw new Error('Unexpected command');
      }

      return step;
    },
  };
}

describe('test database safety', () => {
  it('accepts only the approved disposable test database target', () => {
    expect(validateTestDatabaseTarget(approvedEnvironment).href).toBe(
      approvedEnvironment.E2E_DATABASE_URL,
    );
  });

  it.each([
    ['NODE_ENV', 'development', 'NODE_ENV'],
    ['ALLOW_TEST_DATABASE_RESET', 'false', 'ALLOW_TEST_DATABASE_RESET'],
    [
      'E2E_DATABASE_URL',
      'mysql://bookmark_test@127.0.0.1:55432/bookmark_manager_e2e',
      'protocol',
    ],
    [
      'E2E_DATABASE_URL',
      'postgresql://bookmark_test@localhost:55432/bookmark_manager_e2e',
      'hostname',
    ],
    [
      'E2E_DATABASE_URL',
      'postgresql://bookmark_test@127.0.0.1:5432/bookmark_manager_e2e',
      'port',
    ],
    [
      'E2E_DATABASE_URL',
      'postgresql://bookmark_test@127.0.0.1:55432/bookmark_manager',
      'database',
    ],
  ])('rejects a non-approved %s value', (key, value, rejectedField) => {
    const environment = { ...approvedEnvironment, [key]: value };

    expect(() => validateTestDatabaseTarget(environment)).toThrow(
      rejectedField,
    );
  });

  it('does not include the database URL in a safety error', () => {
    const environment = {
      ...approvedEnvironment,
      E2E_DATABASE_URL:
        'postgresql://secret-password@localhost:55432/bookmark_manager_e2e',
    };

    try {
      validateTestDatabaseTarget(environment);
      throw new Error('Expected target validation to throw');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain(
        environment.E2E_DATABASE_URL,
      );
    }
  });

  it.each([
    '?host=attacker.example',
    '?port=5432',
    '?application_name=e2e',
    '#ignored-fragment',
  ])(
    'rejects an ambiguous destructive target containing %s before any executor call',
    async (suffix) => {
      const environment = {
        ...approvedEnvironment,
        E2E_DATABASE_URL: `${approvedEnvironment.E2E_DATABASE_URL}${suffix}`,
      };
      const fake = createFakeExecutor([]);

      let message = '';
      try {
        await runTestDatabaseSuite({
          env: environment,
          suiteCommand: e2eSuite,
          execute: fake.execute,
        });
      } catch (error: unknown) {
        message = error instanceof Error ? error.message : String(error);
      }

      expect(message).toContain('Rejected test database');
      expect(message).not.toContain(environment.E2E_DATABASE_URL);
      expect(fake.calls).toEqual([]);
    },
  );

  it('accepts only labels from the approved Compose project and service', () => {
    expect(() => validateDockerLabels(approvedLabels)).not.toThrow();
  });

  it.each([
    [
      'com.docker.compose.project',
      'personal-bookmark-manager',
      'com.docker.compose.project',
    ],
    ['com.docker.compose.service', 'postgres', 'com.docker.compose.service'],
  ])('rejects a non-approved Docker %s label', (key, value, rejectedField) => {
    expect(() =>
      validateDockerLabels({ ...approvedLabels, [key]: value }),
    ).toThrow(rejectedField);
  });
});

describe('npm command normalization', () => {
  it('uses node and the bundled npm CLI arguments on Windows', () => {
    expect(
      resolveNpmInvocation({
        platform: 'win32',
        execPath: 'C:\\Program Files\\nodejs\\node.exe',
      }),
    ).toEqual({
      command: 'C:\\Program Files\\nodejs\\node.exe',
      argsPrefix: [
        'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
      ],
    });
  });

  it('retains the npm executable with no wrapper arguments outside Windows', () => {
    expect(
      resolveNpmInvocation({
        platform: 'linux',
        execPath: '/usr/local/bin/node',
      }),
    ).toEqual({ command: 'npm', argsPrefix: [] });
  });

  it('prefixes fixed npm arguments with the Windows CLI path without using a shell', () => {
    expect(
      normalizeNpmInvocation(
        'npm',
        ['run', 'prisma:migrate:deploy', '--workspace', 'backend'],
        {
          platform: 'win32',
          execPath: 'C:\\Program Files\\nodejs\\node.exe',
        },
      ),
    ).toEqual({
      command: 'C:\\Program Files\\nodejs\\node.exe',
      args: [
        'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
        'run',
        'prisma:migrate:deploy',
        '--workspace',
        'backend',
      ],
    });
  });
});

describe('runTestDatabaseSuite', () => {
  it('normalizes both migration and raw suite npm invocations on Windows', async () => {
    const fake = createFakeExecutor([
      { code: 0 },
      { code: 0 },
      { code: 0 },
      { code: 0, stdout: JSON.stringify(approvedLabels) },
      { code: 0 },
    ]);

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
        npmRuntime: {
          platform: 'win32',
          execPath: 'C:\\Program Files\\nodejs\\node.exe',
        },
      }),
    ).resolves.toBe(0);

    expect(fake.calls[1]).toMatchObject({
      command: 'C:\\Program Files\\nodejs\\node.exe',
      shell: false,
      args: [
        'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
        'run',
        'prisma:migrate:deploy',
        '--workspace',
        'backend',
      ],
    });
    expect(fake.calls[2]).toMatchObject({
      command: 'C:\\Program Files\\nodejs\\node.exe',
      shell: false,
      args: [
        'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
        'run',
        'test:e2e:raw',
        '--workspace',
        'backend',
      ],
    });
  });

  it('cleans a partially started test target and preserves a nonzero start code', async () => {
    const fake = createFakeExecutor([
      { code: 23 },
      { code: 0, stdout: JSON.stringify(approvedLabels) },
      { code: 0 },
    ]);

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
      }),
    ).resolves.toBe(23);

    expect(fake.calls.map(({ command, args }) => [command, ...args])).toEqual([
      [
        'docker',
        'compose',
        '--project-name',
        'personal-bookmark-manager-e2e',
        'up',
        '--detach',
        '--wait',
        'postgres-test',
      ],
      [
        'docker',
        'inspect',
        '--format',
        '{{json .Config.Labels}}',
        'personal-bookmark-manager-e2e-postgres-test-1',
      ],
      [
        'docker',
        'compose',
        '--project-name',
        'personal-bookmark-manager-e2e',
        'down',
        '--volumes',
        '--remove-orphans',
      ],
    ]);
  });

  it('preserves a nonzero start code and skips cleanup when labels are rejected', async () => {
    const fake = createFakeExecutor([
      { code: 23 },
      {
        code: 0,
        stdout: JSON.stringify({
          ...approvedLabels,
          'com.docker.compose.service': 'postgres',
        }),
      },
    ]);
    const logs: string[] = [];

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
        logger: { error: (message: string) => logs.push(message) },
      }),
    ).resolves.toBe(23);

    expect(fake.calls).toHaveLength(2);
    expect(logs).toEqual(['Test database label validation failed']);
  });

  it('preserves a nonzero start code and skips cleanup when inspection fails', async () => {
    const fake = createFakeExecutor([{ code: 23 }, { code: 1 }]);
    const logs: string[] = [];

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
        logger: { error: (message: string) => logs.push(message) },
      }),
    ).resolves.toBe(23);

    expect(fake.calls).toHaveLength(2);
    expect(logs).toEqual(['Test database label inspection failed']);
  });

  it('rethrows a start exception after authorized cleanup despite a cleanup failure', async () => {
    const fake = createFakeExecutor([
      new Error('start failure'),
      { code: 0, stdout: JSON.stringify(approvedLabels) },
      new Error('cleanup failure'),
    ]);
    const logs: string[] = [];

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
        logger: { error: (message: string) => logs.push(message) },
      }),
    ).rejects.toThrow('start failure');

    expect(fake.calls).toHaveLength(3);
    expect(logs).toEqual(['Test database cleanup failed']);
  });

  it('runs the safe start, migration, selected suite, label check, and cleanup lifecycle in order', async () => {
    const fake = createFakeExecutor([
      { code: 0 },
      { code: 0 },
      { code: 0 },
      { code: 0, stdout: JSON.stringify(approvedLabels) },
      { code: 0 },
    ]);

    await expect(
      runTestDatabaseSuite({
        env: { ...approvedEnvironment, DATABASE_URL: 'postgresql://unsafe' },
        suiteCommand: e2eSuite,
        execute: fake.execute,
        npmRuntime: { platform: 'linux', execPath: '/usr/local/bin/node' },
      }),
    ).resolves.toBe(0);

    expect(fake.calls.map(({ command, args }) => [command, ...args])).toEqual([
      [
        'docker',
        'compose',
        '--project-name',
        'personal-bookmark-manager-e2e',
        'up',
        '--detach',
        '--wait',
        'postgres-test',
      ],
      ['npm', 'run', 'prisma:migrate:deploy', '--workspace', 'backend'],
      ['npm', 'run', 'test:e2e:raw', '--workspace', 'backend'],
      [
        'docker',
        'inspect',
        '--format',
        '{{json .Config.Labels}}',
        'personal-bookmark-manager-e2e-postgres-test-1',
      ],
      [
        'docker',
        'compose',
        '--project-name',
        'personal-bookmark-manager-e2e',
        'down',
        '--volumes',
        '--remove-orphans',
      ],
    ]);
    expect(fake.calls[1]?.env?.DATABASE_URL).toBe(
      approvedEnvironment.E2E_DATABASE_URL,
    );
    expect(fake.calls[2]?.env?.DATABASE_URL).toBe(
      approvedEnvironment.E2E_DATABASE_URL,
    );
    expect(fake.calls[0]?.captureStdoutBytes).toBeUndefined();
    expect(fake.calls[1]?.captureStdoutBytes).toBeUndefined();
    expect(fake.calls[2]?.captureStdoutBytes).toBeUndefined();
    expect(fake.calls[3]?.captureStdoutBytes).toBe(4096);
    expect(fake.calls[4]?.captureStdoutBytes).toBeUndefined();
  });

  it('uses the revalidated canonical target for migration and suite children', async () => {
    const originalTarget =
      'POSTGRESQL://bookmark_test:bookmark_test@127.0.0.1:55432/bookmark_manager_e2e';
    const canonicalTarget = approvedEnvironment.E2E_DATABASE_URL;
    const fake = createFakeExecutor([
      { code: 0 },
      { code: 0 },
      { code: 0 },
      { code: 0, stdout: JSON.stringify(approvedLabels) },
      { code: 0 },
    ]);

    await expect(
      runTestDatabaseSuite({
        env: { ...approvedEnvironment, E2E_DATABASE_URL: originalTarget },
        suiteCommand: e2eSuite,
        execute: fake.execute,
      }),
    ).resolves.toBe(0);

    expect(fake.calls[1]?.env?.DATABASE_URL).toBe(canonicalTarget);
    expect(fake.calls[2]?.env?.DATABASE_URL).toBe(canonicalTarget);
    expect(fake.calls[1]?.env?.DATABASE_URL).not.toBe(originalTarget);
  });

  it('rejects oversized Docker label output without attempting cleanup', async () => {
    const fake = createFakeExecutor([
      { code: 0 },
      { code: 0 },
      { code: 0 },
      {
        code: 0,
        stdout: JSON.stringify({
          ...approvedLabels,
          padding: 'x'.repeat(4096),
        }),
      },
    ]);

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
      }),
    ).rejects.toThrow('Rejected Docker label inspection output');

    expect(fake.calls).toHaveLength(4);
  });

  it('returns a failing suite code even when cleanup fails in finally', async () => {
    const fake = createFakeExecutor([
      { code: 0 },
      { code: 0 },
      { code: 17 },
      { code: 0, stdout: JSON.stringify(approvedLabels) },
      new Error('cleanup failure'),
    ]);
    const logs: string[] = [];

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
        logger: { error: (message: string) => logs.push(message) },
      }),
    ).resolves.toBe(17);

    expect(fake.calls.at(-1)?.args).toEqual([
      'compose',
      '--project-name',
      'personal-bookmark-manager-e2e',
      'down',
      '--volumes',
      '--remove-orphans',
    ]);
    expect(logs).toEqual(['Test database cleanup failed']);
  });

  it('preserves a migration failure code and skips the selected suite', async () => {
    const fake = createFakeExecutor([
      { code: 0 },
      { code: 12 },
      { code: 0, stdout: JSON.stringify(approvedLabels) },
      { code: 0 },
    ]);

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
      }),
    ).resolves.toBe(12);

    expect(
      fake.calls.map(({ command, args }) => [command, ...args]),
    ).not.toContainEqual([
      'npm',
      'run',
      'test:e2e:raw',
      '--workspace',
      'backend',
    ]);
  });

  it('fails closed without cleanup when the inspected Docker labels are rejected', async () => {
    const fake = createFakeExecutor([
      { code: 0 },
      { code: 0 },
      { code: 0 },
      {
        code: 0,
        stdout: JSON.stringify({
          ...approvedLabels,
          'com.docker.compose.service': 'postgres',
        }),
      },
    ]);

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
      }),
    ).rejects.toThrow('com.docker.compose.service');

    expect(fake.calls).toHaveLength(4);
  });

  it('fails closed without cleanup when label inspection throws', async () => {
    const fake = createFakeExecutor([
      { code: 0 },
      { code: 0 },
      { code: 0 },
      new Error('Docker inspection failed'),
    ]);
    const logs: string[] = [];

    await expect(
      runTestDatabaseSuite({
        env: approvedEnvironment,
        suiteCommand: e2eSuite,
        execute: fake.execute,
        logger: { error: (message: string) => logs.push(message) },
      }),
    ).resolves.toBe(1);

    expect(fake.calls).toHaveLength(4);
    expect(logs).toEqual(['Test database label validation failed']);
  });
});
