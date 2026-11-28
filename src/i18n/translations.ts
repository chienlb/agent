import http from './en/http.json' with { type: 'json' };

export interface Translations {
  http: typeof http;
}

declare module '@nestjs/i18n' {
  interface I18nTypes {
    translations: Translations;
  }
}
