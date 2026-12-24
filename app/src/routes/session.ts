import { Router } from 'express';
import { authenticate, type Sessions } from '../auth.js';
import { AppError } from '../errors.js';

export function createSessionRouter(sessions: Sessions): Router {
  const router = Router();

  router.post('/', (request, response) => {
    const { email, password } = request.body as Record<string, unknown>;
    const user =
      typeof email === 'string' && typeof password === 'string'
        ? authenticate(email, password)
        : null;
    if (!user) {
      throw new AppError(
        401,
        'WRONG_CREDENTIALS',
        'Email or password is wrong',
        'password',
      );
    }
    response.status(201).json({ token: sessions.issue(user), user });
  });

  return router;
}
