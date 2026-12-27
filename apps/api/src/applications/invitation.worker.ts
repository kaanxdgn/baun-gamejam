import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database } from '../db/database';
import { closeInvitation } from './decisions';

/** Süresi dolan davetleri kapatır. Her davet kendi transaction'ındadır; biri hata verirse diğerleri etkilenmez. */
@Injectable()
export class InvitationWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Invitations');
  private timer?: NodeJS.Timeout;
  private running?: Promise<unknown>;
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) private readonly config: Config) {}
  onApplicationBootstrap() {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { this.running ??= this.tick().catch((e) => this.log.error(e.message)).finally(() => { this.running = undefined; }); }, 60_000);
  }
  async onApplicationShutdown() { clearInterval(this.timer); await this.running; }

  async tick() {
    const due = await this.db.selectFrom('invitations as i').innerJoin('applications as a', 'a.id', 'i.application_id').innerJoin('events as e', 'e.id', 'a.event_id')
      .select(['i.id', 'a.id as application_id', 'a.event_id']).where('i.status', '=', 'pending').where('i.respond_by', '<=', new Date()).where('e.status', '=', 'published').limit(100).execute();
    for (const d of due) {
      try {
        await this.db.transaction().execute(async (trx) => {
          await trx.selectFrom('events').select('id').where('id', '=', d.event_id).forUpdate().execute();
          const still = await trx.selectFrom('invitations').select('id').where('id', '=', d.id).where('status', '=', 'pending').forUpdate().executeTakeFirst();
          if (still) await closeInvitation(trx, d.event_id, d.application_id, 'expired');
        });
      } catch (e) { this.log.error(`Davet ${d.id} kapatılamadı: ${(e as Error).message}`); }
    }
    return due.length;
  }
}
