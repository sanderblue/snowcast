import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';

/** App setup shared by main.ts and the e2e tests. */
export function setup(app: NestExpressApplication, webDir = process.env.WEB_DIR ?? join(import.meta.dirname, '../../web/out')) {
  app.setGlobalPrefix('api');
  // Number of proxies in front of the app (1 on Railway, Render or Fly). req.ip is then the address the nearest proxy
  // saw, which a client can't forge, so the rate limiter counts real visitors. 0 (unset) means no proxy.
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 0));
  // The web app's static export, when it has been built. In development `next dev` serves it instead.
  if (existsSync(webDir)) {
    app.useStaticAssets(webDir, {
      setHeaders: (res, path) =>
        res.setHeader('Cache-Control', path.includes('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache'),
    });
  }
}
