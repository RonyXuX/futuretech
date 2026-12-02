import { AuthResponse, User } from '../core/models/auth';

/** Shared test data for the auth tests (a demo customer from V5). */
export const SARA: User = {
  id: 3, email: 'sara.mansour@example.com', firstName: 'Sara', lastName: 'Mansour', phone: null,
  role: 'CUSTOMER', pointsBalance: 1535,
};

export function authResponse(token: string, user: User = SARA): AuthResponse {
  return { accessToken: token, tokenType: 'Bearer', expiresInSeconds: 900, user };
}
