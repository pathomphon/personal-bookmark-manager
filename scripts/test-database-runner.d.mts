export interface TestDatabaseCommand {
  readonly command: string;
  readonly args: readonly string[];
}

export interface TestDatabaseCommandResult {
  readonly code: number;
  readonly stdout?: string;
}

export interface NpmRuntime {
  readonly platform?: string;
  readonly execPath?: string;
}

export function resolveNpmInvocation(runtime?: NpmRuntime): {
  readonly command: string;
  readonly argsPrefix: readonly string[];
};

export function normalizeNpmInvocation(
  command: string,
  args: readonly string[],
  runtime?: NpmRuntime,
): { readonly command: string; readonly args: readonly string[] };

export interface TestDatabaseExecutor {
  (
    command: string,
    args: readonly string[],
    options: {
      readonly env?: Record<string, string | undefined>;
      readonly shell?: false;
      readonly captureStdoutBytes?: number;
    },
  ): Promise<TestDatabaseCommandResult>;
}

export function runTestDatabaseSuite(options: {
  readonly env: Record<string, string | undefined>;
  readonly suiteCommand: TestDatabaseCommand;
  readonly execute?: TestDatabaseExecutor;
  readonly logger?: { readonly error: (message: string) => void };
  readonly npmRuntime?: NpmRuntime;
}): Promise<number>;
