import { Inject, Injectable } from '@nestjs/common';
import { IntervalWorker } from '../common/interval.worker';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database } from '../db/database';
import { closeInvitation } from './decisions';

/** Süresi dolan davetleri kapatır. Her davet kendi transaction'ındadır; biri hata verirse diğerleri etkilenmez. */
@Injectable()
export class InvitationWorker extends IntervalWorker {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) protected readonly config: Config) { super(); }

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
