import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { authenticate, Sessions } from '../src/auth.js';
import { CAMPAIGN, FLIGHT, sessions, setUp, tokenFor } from './support.js';

const PLANNER = { email: 'planner@adboard.test', role: 'planner' } as const;

describe('accounts', () => {
  it.each(['planner', 'reviewer', 'admin'])('knows the %s demo account', (role) => {
    expect(authenticate(`${role}@adboard.test`, `${role}-demo-password`)).toEqual({
      email: `${role}@adboard.test`,
      role,
    });
  });

  it('ignores case and spaces in the email, never in the password', () => {
    expect(authenticate(' Planner@AdBoard.test ', 'planner-demo-password')).toEqual(
      PLANNER,
    );
    expect(authenticate(PLANNER.email, 'Planner-demo-password')).toBeNull();
    expect(authenticate(PLANNER.email, 'planner-demo-password ')).toBeNull();
  });

  it('refuses unknown accounts and other accounts’ passwords', () => {
    expect(authenticate('nobody@adboard.test', 'planner-demo-password')).toBeNull();
    expect(authenticate(PLANNER.email, 'admin-demo-password')).toBeNull();
    expect(authenticate(PLANNER.email, '')).toBeNull();
  });
});

describe('session tokens', () => {
  it('returns the user it was issued for', () => {
    expect(sessions.verify(sessions.issue(PLANNER))).toEqual(PLANNER);
  });

  it('runs out after eight hours', () => {
    let now = Date.parse('2026-01-01T00:00:00Z');
    const clocked = new Sessions('x'.repeat(32), () => now);
    const token = clocked.issue(PLANNER);
    now += 8 * 3_600_000 - 1;
    expect(clocked.verify(token)).toEqual(PLANNER);
    now += 1;
    expect(clocked.verify(token)).toBeNull();
  });

  it('refuses edited, foreign and malformed tokens', () => {
    const [payload = '', signature = ''] = sessions.issue(PLANNER).split('.');
    const edited = Buffer.from(
      JSON.stringify({ ...PLANNER, role: 'admin', exp: Date.now() + 60_000 }),
    ).toString('base64url');
    const foreign = new Sessions('another-secret-of-enough-characters').issue(PLANNER);
    for (const token of [
      `${edited}.${signature}`,
      foreign,
      payload,
      `${payload}.`,
      `.${signature}`,
      `${payload}.${signature}.x`,
      `${payload}.${signature.slice(0, 10)}`,
      '',
    ]) {
      expect(sessions.verify(token), token).toBeNull();
    }
  });

  it('needs a secret of at least 32 characters', () => {
    expect(() => new Sessions('x'.repeat(31))).toThrow('at least 32 characters');
    expect(() => new Sessions('x'.repeat(32))).not.toThrow();
  });
});

describe('POST /api/session', () => {
  it('returns a token that opens the API', async () => {
    const { app } = setUp();
    const signedIn = await request(app)
      .post('/api/session')
      .send({ email: PLANNER.email, password: 'planner-demo-password' });
    expect(signedIn.status).toBe(201);
    expect(signedIn.body.user).toEqual(PLANNER);

    const screens = await request(app)
      .get('/api/screens')
      .set('Authorization', `Bearer ${signedIn.body.token}`);
    expect(screens.status).toBe(200);
  });

  it.each([
    [{ email: PLANNER.email, password: 'wrong' }],
    [{ email: PLANNER.email }],
    [{ password: 'planner-demo-password' }],
    [{ email: [PLANNER.email], password: 'planner-demo-password' }],
    [{ email: PLANNER.email, password: ['planner-demo-password'] }],
    [{}],
  ])('answers 401 to %j', async (body) => {
    const response = await request(setUp().app).post('/api/session').send(body);
    expect(response.status).toBe(401);
    expect(response.body.error).toEqual({
      code: 'WRONG_CREDENTIALS',
      message: 'Email or password is wrong',
      field: 'password',
    });
  });
});

describe('who may do what', () => {
  it.each([
    ['get', '/api/screens'],
    ['get', '/api/campaigns'],
    ['get', '/api/campaigns/cmp_seed_draft'],
    ['post', '/api/campaigns'],
    ['post', '/api/campaigns/cmp_seed_draft/flights'],
    ['delete', '/api/campaigns/cmp_seed_draft/flights/x'],
    ['post', '/api/campaigns/cmp_seed_draft/submit'],
    ['post', '/api/campaigns/cmp_seed_pending/approve'],
    ['post', '/api/campaigns/cmp_seed_pending/reject'],
    ['post', '/api/campaigns/cmp_seed_approved/publish'],
  ] as const)('%s %s needs a session', async (method, path) => {
    const { app, store } = setUp();
    const before = store.listCampaigns();
    for (const authorization of [
      '',
      'Bearer',
      'Bearer x.y',
      `Basic ${tokenFor('admin')}`,
    ]) {
      const agent = request(app);
      const response = await agent[method](path)
        .set('Authorization', authorization)
        .set('x-user', 'admin@adboard.test')
        .set('x-reviewer', 'reviewer@adboard.test');
      expect(response.status).toBe(401);
      expect(response.body.error).toEqual({
        code: 'SIGN_IN_REQUIRED',
        message: 'Sign in to continue',
      });
    }
    expect(store.listCampaigns()).toEqual(before);
  });

  it.each(['approve', 'reject'])('a planner cannot %s', async (action) => {
    const { as, store } = setUp();
    const response = await as(
      'planner',
      'post',
      `/api/campaigns/cmp_seed_pending/${action}`,
      {
        reviewer: 'reviewer@adboard.test',
        reason: 'No',
      },
    ).set('x-reviewer', 'reviewer@adboard.test');
    expect(response.status).toBe(403);
    expect(response.body.error).toEqual({
      code: 'ROLE_REQUIRED',
      message: 'This needs the reviewer or admin role',
    });
    expect(store.getCampaign('cmp_seed_pending').status).toBe('pending_approval');
  });

  it.each(['reviewer', 'admin'] as const)(
    'a %s approves under their own name',
    async (role) => {
      const { as } = setUp();
      const response = await as(role, 'post', '/api/campaigns/cmp_seed_pending/approve', {
        reviewer: 'somebody@else.test',
      });
      expect(response.status).toBe(200);
      expect(response.body.history.at(-1)).toMatchObject({
        actor: `${role}@adboard.test`,
        note: `Approved by ${role}@adboard.test`,
      });
    },
  );

  it('nobody approves a campaign they created', async () => {
    const { as } = setUp();
    const { body: created } = await as('admin', 'post', '/api/campaigns', CAMPAIGN);
    await as('planner', 'post', `/api/campaigns/${created.id}/flights`, FLIGHT);
    await as('planner', 'post', `/api/campaigns/${created.id}/submit`);
    const own = await as('admin', 'post', `/api/campaigns/${created.id}/approve`);
    expect(own.status).toBe(409);
    expect(own.body.error).toMatchObject({ code: 'SELF_APPROVAL', field: 'reviewer' });
    const other = await as('reviewer', 'post', `/api/campaigns/${created.id}/approve`);
    expect(other.body.status).toBe('approved');
  });
});
