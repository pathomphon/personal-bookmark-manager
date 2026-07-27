import { runTestDatabaseSuite } from './test-database-runner.mjs';

try {
  process.exitCode = await runTestDatabaseSuite({
    env: process.env,
    suiteCommand: {
      command: 'npm',
      args: ['run', 'test:integration:raw', '--workspace', 'backend'],
    },
  });
} catch {
  console.error('Test database suite failed');
  process.exitCode = 1;
}
