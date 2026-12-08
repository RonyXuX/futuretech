// Mirrors the backend DTOs in com.futuretech.dto.auth.

export type Role = 'CUSTOMER' | 'STAFF' | 'ADMIN';

export interface User {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: Role;
  pointsBalance: number;
}

/** The refresh token is not in here: the backend sets it as an HttpOnly cookie JavaScript can't read. */
export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  user: User;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string | null;
}
