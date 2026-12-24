import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { CAMPAIGN, FLIGHT, sessions, setUp } from './support.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('campaign routes', () => {
  it('lists screens and campaigns', async () => {
    const { as } = setUp();
    const screens = await as('planner', 'get', '/api/screens');
    expect(screens.body.screens).toHaveLength(6);
    const list = await as('planner', 'get', '/api/campaigns');
    expect(list.body.campaigns).toHaveLength(4);
    expect(list.body.campaigns[1]).toEqual({
      id: 'cmp_seed_pending',
      name: 'Northwind Spring Launch',
      advertiser: 'Northwind Outdoor',
      budgetCents: 2_500_000,
      startDate: '2026-03-01',
      endDate: '2026-03-31',
      status: 'pending_approval',
      flightCount: 2,
      bookedBudgetCents: 7 * 45_000 + 11 * 38_000,
      updatedAt: '2026-01-08T14:30:00.000Z',
    });
  });

  it('creates a trimmed draft owned by the signed-in user', async () => {
    const { as } = setUp();
    const created = await as('planner', 'post', '/api/campaigns', {
      ...CAMPAIGN,
      name: '  Harbor  ',
      advertiser: ' Light ',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      id: 'cmp_new_1',
      name: 'Harbor',
      advertiser: 'Light',
      status: 'draft',
      createdBy: 'planner@adboard.test',
      flights: [],
      history: [
        { event: 'create', from: null, to: 'draft', actor: 'planner@adboard.test' },
      ],
    });
    const read = await as('planner', 'get', '/api/campaigns/cmp_new_1');
    expect(read.body).toEqual(created.body);
  });

  it.each([
    [{ name: '' }, 'NAME_REQUIRED', 'name'],
    [{ name: 7 }, 'NAME_REQUIRED', 'name'],
    [{ advertiser: null }, 'ADVERTISER_REQUIRED', 'advertiser'],
    [{ budgetCents: '800000' }, 'BUDGET_INVALID', 'budgetCents'],
    [{ startDate: '01/08/2026' }, 'DATE_FORMAT_INVALID', 'startDate'],
    [{ endDate: '2026-08-01' }, 'DATE_WINDOW_INVALID', 'endDate'],
  ])('refuses a campaign with %j', async (change, code, field) => {
    const { as, store } = setUp();
    const response = await as('planner', 'post', '/api/campaigns', {
      ...CAMPAIGN,
      ...change,
    });
    expect(response.status).toBe(422);
    expect(response.body.error).toMatchObject({ code, field });
    expect(store.listCampaigns()).toHaveLength(4);
  });

  it('books and removes flights, and keeps the totals right', async () => {
    const { as } = setUp();
    await as('planner', 'post', '/api/campaigns', CAMPAIGN);
    const url = '/api/campaigns/cmp_new_1/flights';
    const booked = await as('planner', 'post', url, FLIGHT);
    expect(booked.status).toBe(201);
    expect(booked.body.totals).toMatchObject({
      flightCount: 1,
      bookedBudgetCents: 360_000,
      remainingBudgetCents: 440_000,
      totalImpressions: 336_000,
    });
    expect(booked.body.flightMetrics).toEqual([
      {
        flightId: 'flt_new_1',
        screenId: 'scr_airport_01',
        days: 8,
        costCents: 360_000,
        impressions: 336_000,
      },
    ]);
    expect(booked.body.history.at(-1)).toMatchObject({
      event: 'flight_added',
      from: 'draft',
      to: 'draft',
      note: 'Skyline Arrivals 2026-08-03 to 2026-08-10',
    });

    const removed = await as('planner', 'delete', `${url}/flt_new_1`);
    expect(removed.status).toBe(200);
    expect(removed.body.deletedFlightId).toBe('flt_new_1');
    expect(removed.body.campaign.flights).toEqual([]);
    expect(removed.body.campaign.history.at(-1)).toMatchObject({
      event: 'flight_removed',
      note: 'Removed flt_new_1',
    });
    const again = await as('planner', 'delete', `${url}/flt_new_1`);
    expect(again.status).toBe(404);
    expect(again.body.error.message).toBe('Flight not found');
  });

  it.each([
    [{ screenId: 'scr_nowhere' }, 'SCREEN_NOT_FOUND', 'screenId'],
    [{ startDate: '2026-07-31' }, 'FLIGHT_OUTSIDE_CAMPAIGN', 'startDate'],
    [{ dailyBudgetCents: 0 }, 'DAILY_BUDGET_INVALID', 'dailyBudgetCents'],
    [{ dailyBudgetCents: 100_001 }, 'BUDGET_EXCEEDED', 'dailyBudgetCents'],
  ])('refuses a flight with %j', async (change, code, field) => {
    const { as, store } = setUp();
    await as('planner', 'post', '/api/campaigns', CAMPAIGN);
    const response = await as('planner', 'post', '/api/campaigns/cmp_new_1/flights', {
      ...FLIGHT,
      ...change,
    });
    expect(response.status).toBe(422);
    expect(response.body.error).toMatchObject({ code, field });
    expect(store.getCampaign('cmp_new_1').flights).toEqual([]);
  });

  it('counts earlier flights against the budget and the calendar', async () => {
    const { as } = setUp();
    await as('planner', 'post', '/api/campaigns', CAMPAIGN);
    const url = '/api/campaigns/cmp_new_1/flights';
    await as('planner', 'post', url, FLIGHT);
    const overlapping = await as('planner', 'post', url, {
      ...FLIGHT,
      startDate: '2026-08-10',
      endDate: '2026-08-12',
    });
    expect(overlapping.body.error).toMatchObject({
      code: 'FLIGHT_OVERLAP',
      message: 'Screen is already booked on overlapping dates (flight flt_new_1)',
      field: 'startDate',
    });
    const next = { ...FLIGHT, startDate: '2026-08-11', endDate: '2026-08-11' };
    const tooMuch = await as('planner', 'post', url, {
      ...next,
      dailyBudgetCents: 440_001,
    });
    expect(tooMuch.body.error.code).toBe('BUDGET_EXCEEDED');
    const exact = await as('planner', 'post', url, {
      ...next,
      dailyBudgetCents: 440_000,
    });
    expect(exact.body.totals.remainingBudgetCents).toBe(0);
  });

  it.each(['cmp_seed_pending', 'cmp_seed_approved', 'cmp_seed_live'])(
    'keeps the flights of %s as they are',
    async (id) => {
      const { as, store } = setUp();
      const before = store.getCampaign(id);
      const url = `/api/campaigns/${id}/flights`;
      const added = await as('planner', 'post', url, FLIGHT);
      const removed = await as('planner', 'delete', `${url}/${before.flights[0]?.id}`);
      for (const response of [added, removed]) {
        expect(response.status).toBe(409);
        expect(response.body.error).toEqual({
          code: 'CAMPAIGN_LOCKED',
          message: 'Flights can only be changed while the campaign is a draft',
          field: 'status',
        });
      }
      expect(store.getCampaign(id)).toEqual(before);
    },
  );
});

describe('the approval flow', () => {
  it('goes from draft to live and records every step', async () => {
    const { as } = setUp();
    await as('planner', 'post', '/api/campaigns', CAMPAIGN);
    const url = '/api/campaigns/cmp_new_1';
    const empty = await as('planner', 'post', `${url}/submit`);
    expect(empty.status).toBe(422);
    expect(empty.body.error).toMatchObject({ code: 'NO_FLIGHTS', field: 'flights' });

    await as('planner', 'post', `${url}/flights`, FLIGHT);
    expect((await as('planner', 'post', `${url}/submit`)).body.status).toBe(
      'pending_approval',
    );

    const silent = await as('reviewer', 'post', `${url}/reject`, { reason: '  ' });
    expect(silent.status).toBe(422);
    expect(silent.body.error).toMatchObject({
      code: 'REJECTION_REASON_REQUIRED',
      field: 'reason',
    });
    const rejected = await as('reviewer', 'post', `${url}/reject`, {
      reason: ' Too long ',
    });
    expect(rejected.body.status).toBe('draft');
    expect(rejected.body.lastRejection).toMatchObject({
      reason: 'Too long',
      reviewer: 'reviewer@adboard.test',
    });

    await as('planner', 'post', `${url}/submit`);
    const approved = await as('reviewer', 'post', `${url}/approve`);
    expect(approved.body.status).toBe('approved');
    expect(approved.body.publishedAt).toBeUndefined();
    const live = await as('planner', 'post', `${url}/publish`);
    expect(live.body.status).toBe('live');
    expect(live.body.publishedAt).toBe(live.body.updatedAt);
    expect(
      live.body.history.map((entry: { event: string; note?: string }) => [
        entry.event,
        entry.note,
      ]),
    ).toEqual([
      ['create', undefined],
      ['flight_added', 'Skyline Arrivals 2026-08-03 to 2026-08-10'],
      ['submit', undefined],
      ['reject', 'Too long'],
      ['submit', undefined],
      ['approve', 'Approved by reviewer@adboard.test'],
      ['publish', undefined],
    ]);
  });

  it.each([
    ['cmp_seed_draft', ['approve', 'reject', 'publish']],
    ['cmp_seed_pending', ['submit', 'publish']],
    ['cmp_seed_approved', ['submit', 'approve', 'reject']],
    ['cmp_seed_live', ['submit', 'approve', 'reject', 'publish']],
  ])('refuses wrong steps for %s', async (id, actions) => {
    const { as, store } = setUp();
    const before = store.getCampaign(id);
    for (const action of actions) {
      const response = await as('admin', 'post', `/api/campaigns/${id}/${action}`, {
        reason: 'x',
      });
      expect(response.status).toBe(409);
      expect(response.body.error).toMatchObject({
        code: 'INVALID_TRANSITION',
        message: `Cannot ${action} a campaign while it is in ${before.status} status`,
        field: 'status',
      });
    }
    expect(store.getCampaign(id)).toEqual(before);
  });
});

describe('the server around the routes', () => {
  it('answers health checks without a session', async () => {
    const response = await request(setUp().app).get('/api/health');
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('tells browsers not to store answers and allows the sign-in header', async () => {
    const response = await request(setUp().app).options('/api/campaigns');
    expect(response.status).toBe(204);
    expect(response.headers).toMatchObject({
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
      'access-control-allow-headers': 'Content-Type,Authorization',
    });
  });

  it('answers 404 for unknown routes and campaigns', async () => {
    const { app, as } = setUp();
    const route = await request(app).get('/api/nothing');
    expect(route.status).toBe(404);
    expect(route.body.error).toEqual({ code: 'NOT_FOUND', message: 'Route not found' });
    const campaign = await as('planner', 'get', '/api/campaigns/cmp_none');
    expect(campaign.status).toBe(404);
    expect(campaign.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'Campaign not found',
    });
  });

  it('answers 400 to broken JSON', async () => {
    const response = await request(setUp().app)
      .post('/api/session')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
  });

  it('hides the details of unexpected errors', async () => {
    const { as, store } = setUp();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(store, 'listScreens').mockImplementation(() => {
      throw new Error('disk path /secret');
    });
    const response = await as('planner', 'get', '/api/screens');
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' },
    });
    expect(log).toHaveBeenCalledOnce();
  });

  it('serves the test reset only when asked to', async () => {
    expect((await request(setUp().app).post('/api/test/reset')).status).toBe(404);

    const { app, as } = setUp({ testReset: true });
    await as('planner', 'post', '/api/campaigns', CAMPAIGN);
    const reset = await request(app).post('/api/test/reset');
    expect(reset.body).toEqual({ ok: true, screens: 6, campaigns: 4 });
    expect((await as('planner', 'get', '/api/campaigns')).body.campaigns).toHaveLength(4);
  });

  it('reads the reset switch and the secret from the environment', async () => {
    vi.stubEnv('ALLOW_TEST_RESET', '1');
    vi.stubEnv('SESSION_SECRET', 'too short');
    expect(() => createApp({ filePath: null })).toThrow('at least 32 characters');
    const app = createApp({ filePath: null, sessions });
    expect((await request(app).post('/api/test/reset')).status).toBe(200);
  });
});
