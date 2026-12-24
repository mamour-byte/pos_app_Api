import { Request } from 'express';

/**
 * Represents the authenticated user payload extracted from the JWT token.
 * This is the single source of truth for typing `req.user` across all controllers.
 */
export interface AuthenticatedUser {
  userId: string;
  email?: string | null;
  phoneNumber?: string | null;
  companyId: string;
  role: string;
  branchId: string | null;
}

/**
 * Extends the Express Request with the authenticated user and optional rawBody (for webhooks).
 */
export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
  rawBody?: Buffer;
}
