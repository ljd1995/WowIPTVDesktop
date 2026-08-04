export class WowError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class NoActiveSourceError extends WowError {
  constructor() {
    super("no_active_source", "No active source selected");
  }
}

export class SourceNotSupportedError extends WowError {
  constructor() {
    super("source_not_supported", "This feature is not supported for the current source type");
  }
}

export class NetworkError extends WowError {
  constructor(message = "Network error") {
    super("network", message);
  }
}

export class ParseError extends WowError {
  constructor(message = "Parse error") {
    super("parse", message);
  }
}

export class AuthError extends WowError {
  constructor(message = "Authentication failed") {
    super("auth", message);
  }
}

export function toWowError(e: unknown): WowError {
  if (e instanceof WowError) return e;
  if (e instanceof TypeError) return new NetworkError(e.message);
  return new WowError("unknown", e instanceof Error ? e.message : String(e));
}
