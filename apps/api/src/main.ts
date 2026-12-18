import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { setup } from './setup.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule);
setup(app);
app.enableShutdownHooks();
// API_PORT wins over PORT so a dev shell where PORT belongs to the web app can't make both claim one port.
await app.listen(process.env.API_PORT ?? process.env.PORT ?? 3001);
