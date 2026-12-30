import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { QueryResultRow } from 'pg';
import type { UserRole, UUID } from '@vidyasetu/contracts';
import { verifyAccessToken, hashToken } from '../utils/jwt';
import { isTokenBlacklisted } from '../config/redis';
import { query } from '../config/db';
import * as R from '../utils/response';

interface SchoolContextRow extends QueryResultRow {
  id: UUID;
}

interface TeacherContextRow extends QueryResultRow {
  school_id: UUID;
  teacher_id: UUID;
}

interface AccountStatusRow extends QueryResultRow {
  status: string;
  role: UserRole;
  password_changed_at: string | null;
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void | Response> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return R.unauthorized(res, 'No token provided');
    }

    const token = header.split(' ')[1];
    if (!token) return R.unauthorized(res, 'No token provided');

    if (await isTokenBlacklisted(hashToken(token))) {
      return R.unauthorized(res, 'Token has been revoked');
    }

    const decoded = verifyAccessToken(token);
    const { rows: [account] } = await query<AccountStatusRow>(
      `SELECT status,role,to_jsonb(users)->>'password_changed_at' AS password_changed_at FROM users WHERE id=$1 LIMIT 1`,
      [decoded.userId],
    );
    if (!account) return R.unauthorized(res, 'Account no longer exists');
    const changedAt = account.password_changed_at ? new Date(account.password_changed_at).getTime() : 0;
    // New JWTs bind to the exact credential version. Pre-release JWTs
    // remain valid only when issued after the last password change.
    if (decoded.credentialChangedAt !== undefined ? decoded.credentialChangedAt !== changedAt
      : changedAt > (Number(decoded.iat || 0) + 1) * 1000) {
      return R.unauthorized(res, 'Password changed; sign in again');
    }
    if (account.role !== decoded.role) return R.unauthorized(res, 'Account role has changed');
    if (account.status === 'PENDING') {
      return R.forbidden(res, 'Account approval is pending');
    }
    if (account.status === 'SUSPENDED') {
      return R.forbidden(res, 'Account suspended. Contact support.');
    }

    if (decoded.role === 'SCHOOL_ADMIN') {
      const { rows: [school] } = await query<SchoolContextRow>(
        "SELECT id FROM schools WHERE admin_user_id = $1 AND status='ACTIVE' LIMIT 1",
        [decoded.userId],
      );
      if (!school) return R.forbidden(res, 'School verification is pending or the School is inactive');
      decoded.schoolId = school.id;
    }

    if (decoded.role === 'TEACHER') {
      // Preserve the established Teacher identity boundary: an ACTIVE/ON_LEAVE
      // teachers row is the canonical, School-approved membership. Public
      // self-registered Teachers remain blocked above while users.status=PENDING
      // and are activated only when the School approves their request.
      const { rows: [teacher] } = await query<TeacherContextRow>(
        `SELECT t.school_id, t.id AS teacher_id
         FROM teachers t JOIN schools s ON s.id=t.school_id
         WHERE t.user_id = $1 AND t.status IN ('ACTIVE','ON_LEAVE') AND s.status='ACTIVE'
         LIMIT 1`,
        [decoded.userId],
      );
      if (!teacher) return R.forbidden(res, 'Teacher School membership is pending, inactive, or unavailable');
      decoded.schoolId = teacher.school_id;
      decoded.teacherId = teacher.teacher_id;
    }

    req.user = decoded;
    next();
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'TokenExpiredError') {
      return R.unauthorized(res, 'Token expired');
    }
    return R.unauthorized(res, 'Invalid token');
  }
}

export function authorize(...roles: UserRole[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void | Response => {
    if (!req.user) return R.unauthorized(res);
    if (!roles.includes(req.user.role)) {
      return R.forbidden(res, `Role ${req.user.role} is not allowed here`);
    }
    next();
  };
}
