import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { OpenMeteoSource, SampleSource, WeatherSource } from './weather/sources.js';
import { WeatherController } from './weather/weather.controller.js';
import { WeatherService } from './weather/weather.service.js';

@Module({
  imports: [
    // Per visitor IP (see TRUST_PROXY in setup.ts). Protects the Open-Meteo quota from coordinate sweeps; a normal visit makes about 3 calls.
    // shortcut: in-memory limits per instance; move to a shared store if the API runs on several instances.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
  ],
  controllers: [WeatherController],
  providers: [
    WeatherService,
    // WEATHER_SOURCE=sample serves saved data (demos, offline, tests); anything else calls Open-Meteo.
    { provide: WeatherSource, useClass: process.env.WEATHER_SOURCE === 'sample' ? SampleSource : OpenMeteoSource },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
