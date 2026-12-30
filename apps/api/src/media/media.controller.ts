import { Controller, Delete, Get, HttpCode, Ip, Post, Put, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { albumSchema, commentSchema, MEDIA_VIDEO_BYTES, mediaQuery, mediaReportSchema, mediaSchema, moderateSchema } from '@gj/shared';
import { Param } from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';
import { type Auth, EventRoles, Public, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { badRequest } from '../common/errors';
import { IdParam, ZBody, ZForm, ZQuery } from '../common/zod';
import type { Upload } from '../files/files.service';
import { MediaService } from './media.service';

type Input = z.infer<typeof mediaSchema>;
const Members = () => EventRoles('organizer', 'instructor', 'assistant_instructor', 'jury', 'participant');

@Controller()
export class MediaController {
  constructor(private readonly media: MediaService) {}
  @Public() @Get('public/events/:slug/media')
  list(@CurrentAuth() a: Auth | undefined, @Param('slug') slug: string, @ZQuery(mediaQuery) q: z.infer<typeof mediaQuery>) { return this.media.list(a, slug, q); }
  @Public() @Get('public/media/:postId')
  detail(@CurrentAuth() a: Auth | undefined, @IdParam('postId') p: string) { return this.media.detail(a, p); }
  @Public() @Get('public/media/:postId/file')
  file(@CurrentAuth() a: Auth | undefined, @IdParam('postId') p: string, @Res() res: Response) { return this.media.send(a, p, false, res); }
  @Public() @Get('public/media/:postId/thumb')
  thumb(@CurrentAuth() a: Auth | undefined, @IdParam('postId') p: string, @Res() res: Response) { return this.media.send(a, p, true, res); }
  @SignedIn() @Post('media/:postId/report') @HttpCode(204)
  report(@CurrentAuth() a: Auth, @IdParam('postId') p: string, @ZBody(mediaReportSchema) b: { reason: string }) { return this.media.report(a, p, b.reason); }

  @Members() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post('events/:eventId/media') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MEDIA_VIDEO_BYTES, files: 1, fields: 2, fieldSize: 100_000 } }))
  create(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZForm(mediaSchema) b: Input, @UploadedFile() file: Upload | undefined) {
    if (!file) throw badRequest('validation', 'Bir fotoğraf veya video seç.', { file: 'Bir fotoğraf veya video seç' });
    return this.media.create(a, e, b, file);
  }
  @Members() @Get('events/:eventId/media-tags')
  tags(@IdParam('eventId') e: string) { return this.media.tagOptions(e); }
  @Members() @Put('events/:eventId/media/:postId') @HttpCode(204)
  update(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('postId') p: string, @ZBody(mediaSchema) b: Input) { return this.media.update(a, e, p, b); }
  @Members() @Delete('events/:eventId/media/:postId') @HttpCode(204)
  remove(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('postId') p: string, @Ip() ip: string) { return this.media.remove(a, e, p, ip); }
  @Members() @Put('events/:eventId/media/:postId/like') @HttpCode(204)
  like(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('postId') p: string) { return this.media.like(a, e, p, true); }
  @Members() @Delete('events/:eventId/media/:postId/like') @HttpCode(204)
  unlike(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('postId') p: string) { return this.media.like(a, e, p, false); }
  @Members() @Delete('events/:eventId/media/:postId/my-tag') @HttpCode(204)
  untag(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('postId') p: string) { return this.media.untagMe(a, e, p); }
  @Members() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('events/:eventId/media/:postId/comments') @HttpCode(204)
  comment(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('postId') p: string, @ZBody(commentSchema) b: { body: string }) { return this.media.comment(a, e, p, b.body); }
  @Members() @Delete('events/:eventId/media-comments/:commentId') @HttpCode(204)
  removeComment(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('commentId') c: string, @Ip() ip: string) { return this.media.removeComment(a, e, c, ip); }

  @EventRoles('organizer') @Get('events/:eventId/media-reports')
  reports(@CurrentAuth() a: Auth, @IdParam('eventId') e: string) { return this.media.reports(a, e); }
  @EventRoles('organizer') @Post('events/:eventId/media/:postId/moderate') @HttpCode(204)
  moderate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('postId') p: string, @ZBody(moderateSchema) b: z.infer<typeof moderateSchema>, @Ip() ip: string) { return this.media.moderate(a, e, p, b, ip); }
  @EventRoles('organizer') @Post('events/:eventId/albums') @HttpCode(204)
  addAlbum(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(albumSchema) b: { name: string }, @Ip() ip: string) { return this.media.addAlbum(a, e, b.name, ip); }
  @EventRoles('organizer') @Delete('events/:eventId/albums/:albumId') @HttpCode(204)
  removeAlbum(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('albumId') id: string, @Ip() ip: string) { return this.media.removeAlbum(a, e, id, ip); }
}
