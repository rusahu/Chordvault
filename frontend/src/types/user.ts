export interface User {
  id: number;
  username: string;
  role: string;
  sessionId: string;
  displayName?: string;
  googleStatus?: 'available' | 'linked' | 'verified';
  passwordEnabled?: boolean;
}

export interface AuthConfig {
  allowRegistration: boolean;
  invitesEnabled: boolean;
  turnstileSiteKey: string | null;
  demoMode: boolean;
  googleEnabled?: boolean;
  passwordEnabled?: boolean;
}

export type AuthResponse = User | { enrollment: true; username: string; google: boolean };
