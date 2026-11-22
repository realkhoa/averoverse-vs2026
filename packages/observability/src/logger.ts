/**
 * Structured logger.
 *
 * Workers Logs indexes JSON lines, so one event per line with stable fields is
 * the difference between "logs exist" and "logs are queryable". Never log a raw
 * player payload here: handles and ids are fine, save contents are not.
 */
export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
}

function emit(level: 'debug' | 'info' | 'warn' | 'error', base: LogFields) {
  return (message: string, fields?: LogFields): void => {
    const line = { level, message, ...base, ...fields, timestamp: Date.now() };
    // `console.log` is captured by Workers Logs; `console.error` would land in
    // the exception stream and page on-call for a handled warning.
    console.log(JSON.stringify(line));
  };
}

export function createLogger(base: LogFields = {}): Logger {
  return {
    debug: emit('debug', base),
    info: emit('info', base),
    warn: emit('warn', base),
    error: emit('error', base),
    child: (fields: LogFields) => createLogger({ ...base, ...fields }),
  };
}

/** No-op logger for pure unit tests and for paths where logging would be noise. */
export const silentLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => silentLogger,
};
