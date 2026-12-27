import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../common/access';
import { IdParam } from '../common/zod';
import { FilesService } from './files.service';

@Controller('public/files')
export class FilesController {
  constructor(private readonly files: FilesService) {}
  @Public() @Get(':fileId')
  get(@IdParam('fileId') id: string, @Res() res: Response) { return this.files.sendPublic(id, res); }
}
