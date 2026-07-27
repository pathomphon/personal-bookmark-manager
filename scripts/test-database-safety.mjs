const EXPECTED_TARGET = {
  nodeEnv: 'test',
  resetFlag: 'true',
  protocol: 'postgresql:',
  hostname: '127.0.0.1',
  port: '55432',
  database: 'bookmark_manager_e2e',
};

const EXPECTED_LABELS = {
  project: 'personal-bookmark-manager-e2e',
  service: 'postgres-test',
};

function reject(field) {
  throw new Error(`Rejected test database ${field}`);
}

export function validateTestDatabaseTarget(env) {
  if (env.NODE_ENV !== EXPECTED_TARGET.nodeEnv) {
    reject('NODE_ENV');
  }

  if (env.ALLOW_TEST_DATABASE_RESET !== EXPECTED_TARGET.resetFlag) {
    reject('ALLOW_TEST_DATABASE_RESET');
  }

  if (typeof env.E2E_DATABASE_URL !== 'string') {
    reject('E2E_DATABASE_URL');
  }

  let target;
  try {
    target = new URL(env.E2E_DATABASE_URL);
  } catch {
    reject('E2E_DATABASE_URL');
  }

  if (env.E2E_DATABASE_URL.includes('?')) {
    reject('query');
  }

  if (env.E2E_DATABASE_URL.includes('#')) {
    reject('fragment');
  }

  if (target.protocol !== EXPECTED_TARGET.protocol) {
    reject('protocol');
  }

  if (target.hostname !== EXPECTED_TARGET.hostname) {
    reject('hostname');
  }

  if (target.port !== EXPECTED_TARGET.port) {
    reject('port');
  }

  if (target.pathname !== `/${EXPECTED_TARGET.database}`) {
    reject('database');
  }

  return target;
}

export function validateDockerLabels(labels) {
  if (
    labels === null ||
    typeof labels !== 'object' ||
    Array.isArray(labels) ||
    labels['com.docker.compose.project'] !== EXPECTED_LABELS.project
  ) {
    reject('com.docker.compose.project');
  }

  if (labels['com.docker.compose.service'] !== EXPECTED_LABELS.service) {
    reject('com.docker.compose.service');
  }
}
