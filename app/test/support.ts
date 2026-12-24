import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Sessions, type Role } from '../src/auth.js';
import { Store } from '../src/store.js';

export const sessions = new Sessions('a-secret-that-is-only-used-by-tests');

export function tokenFor(role: Role): string {
  return sessions.issue({ email: `${role}@adboard.test`, role });
}

export function setUp(options: { testReset?: boolean } = {}): {
  app: Express;
  store: Store;
  as: (
    role: Role,
    method: 'get' | 'post' | 'delete',
    path: string,
    body?: object,
  ) => request.Test;
} {
  const store = new Store();
  const app = createApp({ store, sessions, testReset: options.testReset ?? false });
  return {
    app,
    store,
    as: (role, method, path, body) => {
      const agent = request(app);
      const test = agent[method](path).set('Authorization', `Bearer ${tokenFor(role)}`);
      return body ? test.send(body) : test;
    },
  };
}

export const CAMPAIGN = {
  name: 'Harbor Light Summer Push',
  advertiser: 'Harbor Light',
  budgetCents: 800_000,
  startDate: '2026-08-01',
  endDate: '2026-08-31',
};

export const FLIGHT = {
  screenId: 'scr_airport_01',
  startDate: '2026-08-03',
  endDate: '2026-08-10',
  dailyBudgetCents: 45_000,
};
