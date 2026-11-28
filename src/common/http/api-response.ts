export type GeoIp = {
  ip: string;
  country: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type ApiMeta = {
  geoip: GeoIp;
};

export type ApiSuccess<T> = {
  success: true;
  data: T;
  meta: ApiMeta;
};

export type ApiError = {
  success: false;
  statusCode: number;
  message: string;
  meta: ApiMeta;
};
