import type { LoggerService } from '@nestjs/common';

// Never serialize supplied messages, objects, exception stacks or optional logger arguments.
export function safeRecord(level: string, args: unknown[]) {
  const first = typeof args[0] === 'string' ? args[0] : '';
  const area = first.startsWith('FCM')
    ? 'fcm'
    : first.startsWith('Razorpay')
      ? 'payments'
      : 'application';
  return JSON.stringify({ event: `${area}_${level}`, level });
}
export class ProductionLogger implements LoggerService {
  private emit(level: string, args: unknown[]) {
    process.stdout.write(safeRecord(level, args) + '\n');
  }
  log(...args: unknown[]) {
    this.emit('info', args);
  }
  error(...args: unknown[]) {
    this.emit('error', args);
  }
  warn(...args: unknown[]) {
    this.emit('warn', args);
  }
  debug(...args: unknown[]) {
    this.emit('debug', args);
  }
  verbose(...args: unknown[]) {
    this.emit('debug', args);
  }
  fatal(...args: unknown[]) {
    this.emit('fatal', args);
  }
}
export function installProductionConsole() {
  if (process.env.NODE_ENV !== 'production') return;
  const logger = new ProductionLogger();
  console.log = (...args: unknown[]) => logger.log(...args);
  console.info = (...args: unknown[]) => logger.log(...args);
  console.warn = (...args: unknown[]) => logger.warn(...args);
  console.error = (...args: unknown[]) => logger.error(...args);
  console.debug = (...args: unknown[]) => logger.debug(...args);
}
