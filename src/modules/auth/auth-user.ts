export type AuthUser = {
  id: string;
  email: string;
};

export {};

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
