export class AuthenticationRequiredError extends Error {
  constructor() {
    super('Authentication required');
    this.name = 'AuthenticationRequiredError';
  }
}

export class DependencyUnavailableError extends Error {
  constructor() {
    super('Dependency unavailable');
    this.name = 'DependencyUnavailableError';
  }
}
