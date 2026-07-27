export interface TestDatabaseCommand {
  readonly command: string;
  readonly args: readonly string[];
}

export interface TestDatabaseCommandResult {
  readonly code: number;
  readonly stdout?: string;
}

export interface TestDatabaseExecutor {
  (
    command: string,
    args: readonly string[],
    options: { readonly env?: Record<string, string | undefined> },
  ): Promise<TestDatabaseCommandResult>;
}

export function runTestDatabaseSuite(options: {
  readonly env: Record<string, string | undefined>;
  readonly suiteCommand: TestDatabaseCommand;
  readonly execute?: TestDatabaseExecutor;
  readonly logger?: { readonly error: (message: string) => void };
}): Promise<number>;
