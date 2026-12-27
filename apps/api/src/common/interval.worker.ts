import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { Config } from '../config';

/** Belirli aralıkla çalışan iş. Önceki tur bitmeden yenisi başlamaz; testler tick() fonksiyonunu kendisi çağırır. */
export abstract class IntervalWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  protected readonly log = new Logger(this.constructor.name);
  protected abstract readonly config: Config;
  protected readonly everyMs: number = 60_000;
  private timer?: NodeJS.Timeout;
  private running?: Promise<unknown>;
  abstract tick(): Promise<number>;

  onApplicationBootstrap() {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { this.running ??= this.tick().catch((e) => this.log.error(e.message)).finally(() => { this.running = undefined; }); }, this.everyMs);
  }
  async onApplicationShutdown() { clearInterval(this.timer); await this.running; }
}
