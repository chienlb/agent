import { createReadStream, type ReadStream } from 'node:fs';
import { join } from 'node:path';
import { Controller, Get, Header, HttpCode } from '@nestjs/common';
import { Public } from '@nestjs/authentication';

const studioRoot = join(import.meta.dirname, '../../public/studio');

@Controller('studio')
export class StudioController {
  @Public()
  @Get()
  @HttpCode(200)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-cache')
  page(): ReadStream {
    return createReadStream(join(studioRoot, 'index.html'));
  }

  @Public()
  @Get('app.css')
  @HttpCode(200)
  @Header('Content-Type', 'text/css; charset=utf-8')
  @Header('Cache-Control', 'no-cache')
  css(): ReadStream {
    return createReadStream(join(studioRoot, 'app.css'));
  }

  @Public()
  @Get('app.js')
  @HttpCode(200)
  @Header('Content-Type', 'text/javascript; charset=utf-8')
  @Header('Cache-Control', 'no-cache')
  script(): ReadStream {
    return createReadStream(join(studioRoot, 'app.js'));
  }
}
