import { Module } from '@nestjs/common';
import {
  AcceptLanguageLocaleResolver,
  I18nModule,
  JsonI18nLoader,
} from '@nestjs/i18n';
import './translations.js';

const env = process.env.NODE_ENV ?? 'development';
const supportedLocales = ['en', 'vi'] as const;

@Module({
  imports: [
    I18nModule.forRoot({
      defaultLocale: 'en',
      supportedLocales: [...supportedLocales],
      loader: new JsonI18nLoader({
        path: import.meta.dirname,
        watch: env === 'development',
      }),
      resolvers: [new AcceptLanguageLocaleResolver()],
      missingKey: env === 'production' ? 'fallback' : 'throw',
      responseHeaders: false,
    }),
  ],
})
export class AppI18nModule {}
