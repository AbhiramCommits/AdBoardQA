import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from './errors.js';

export const ROLES = ['planner', 'reviewer', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export interface SessionUser {
  email: string;
  role: Role;
}

interface Account extends SessionUser {
  salt: string;
  passwordHash: string;
}

const SESSION_MS = 8 * 60 * 60 * 1000;

// Demo accounts. Their passwords are in the README; only scrypt hashes are kept here.
const ACCOUNTS: readonly Account[] = [
  {
    email: 'planner@adboard.test',
    role: 'planner',
    salt: 'adboard-planner',
    passwordHash: '06a2c8704c39f340e32e3539fd63845724bdc6388350a4743a9266211b72998c',
  },
  {
    email: 'reviewer@adboard.test',
    role: 'reviewer',
    salt: 'adboard-reviewer',
    passwordHash: '64ec461a81d8f0a06237bcaad698a89f797d5d76321361346dab13cb16307979',
  },
  {
    email: 'admin@adboard.test',
    role: 'admin',
    salt: 'adboard-admin',
    passwordHash: '14aa058606194f0928f0777319ed707946f384ed0c61ed6767227a06bbf9aa15',
  },
];

function hashPassword(password: string, salt: string): Buffer {
  return scryptSync(password, salt, 32);
}

export function authenticate(email: string, password: string): SessionUser | null {
  const wanted = email.trim().toLowerCase();
  const account = ACCOUNTS.find((candidate) => candidate.email === wanted);
  // Hash even for an unknown address, so the response time doesn't reveal which exist.
  const actual = hashPassword(password, account?.salt ?? 'unknown');
  if (!account || !timingSafeEqual(actual, Buffer.from(account.passwordHash, 'hex'))) {
    return null;
  }
  return { email: account.email, role: account.role };
}

/** Issues and checks `payload.signature` tokens, signed with HMAC-SHA256. */
export class Sessions {
  constructor(
    private readonly secret: string,
    private readonly now: () => number = Date.now,
  ) {
    if (secret.length < 32) {
      throw new Error('The session secret needs at least 32 characters');
    }
  }

  issue(user: SessionUser): string {
    const payload = Buffer.from(
      JSON.stringify({ ...user, exp: this.now() + SESSION_MS }),
    ).toString('base64url');
    return `${payload}.${this.sign(payload).toString('base64url')}`;
  }

  verify(token: string): SessionUser | null {
    const [payload, signature, ...rest] = token.split('.');
    if (!payload || !signature || rest.length > 0) {
      return null;
    }
    const expected = this.sign(payload);
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return null;
    }
    // The signature matches, so this server wrote the payload.
    const { email, role, exp } = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as SessionUser & { exp: number };
    return exp > this.now() ? { email, role } : null;
  }

  private sign(payload: string): Buffer {
    return createHmac('sha256', this.secret).update(payload).digest();
  }
}

export function requireSession(sessions: Sessions) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const [scheme, token] = (request.header('authorization') ?? '').split(' ');
    const user = scheme === 'Bearer' && token ? sessions.verify(token) : null;
    if (!user) {
      throw new AppError(401, 'SIGN_IN_REQUIRED', 'Sign in to continue');
    }
    response.locals['user'] = user;
    next();
  };
}

export function requireRole(...roles: Role[]) {
  return (_request: Request, response: Response, next: NextFunction): void => {
    if (!roles.includes(sessionUser(response).role)) {
      throw new AppError(
        403,
        'ROLE_REQUIRED',
        `This needs the ${roles.join(' or ')} role`,
      );
    }
    next();
  };
}

export function sessionUser(response: Response): SessionUser {
  return response.locals['user'] as SessionUser;
}
