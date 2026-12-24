import type {
  Campaign,
  CampaignPayload,
  FlightPayload,
  Role,
  UserSession,
} from './types';

const DEFAULT_CAMPAIGN: CampaignPayload = {
  name: 'Harbor Light Summer Push',
  advertiser: 'Harbor Light',
  budgetCents: 800_000,
  startDate: '2026-08-01',
  endDate: '2026-08-31',
};

Cypress.Commands.add('resetDb', () => {
  return cy.request({ method: 'POST', url: '/api/test/reset' }).then((response) => {
    expect(response.status).to.eq(200);
    return response.body as { ok: boolean; screens: number; campaigns: number };
  });
});

const sessions = new Map<Role, UserSession>();

Cypress.Commands.add('sessionFor', (role: Role) => {
  const known = sessions.get(role);
  if (known) {
    return cy.wrap(known, { log: false });
  }
  return cy
    .request({
      method: 'POST',
      url: '/api/session',
      body: { email: `${role}@adboard.test`, password: `${role}-demo-password` },
    })
    .then((response) => {
      const session = response.body as UserSession;
      sessions.set(role, session);
      return session;
    });
});

Cypress.Commands.add('apiAs', (role, options) => {
  const request = typeof options === 'string' ? { url: options } : options;
  return cy.sessionFor(role).then(({ token }) =>
    cy.request({
      ...request,
      headers: { ...request.headers, Authorization: `Bearer ${token}` },
    }),
  );
});

Cypress.Commands.add(
  'apiCreateCampaign',
  (payload: Partial<CampaignPayload> = {}, role: Role = 'planner') => {
    return cy
      .apiAs(role, {
        method: 'POST',
        url: '/api/campaigns',
        body: { ...DEFAULT_CAMPAIGN, ...payload },
      })
      .then((response) => {
        expect(response.status).to.eq(201);
        return response.body as Campaign;
      });
  },
);

Cypress.Commands.add(
  'seedCampaign',
  (payload: Partial<CampaignPayload> = {}, role: Role = 'planner') => {
    return cy.fixture<CampaignPayload>('campaign.json').then((fixture) => {
      return cy.apiCreateCampaign({ ...fixture, ...payload }, role);
    });
  },
);

Cypress.Commands.add('apiAddFlight', (campaignId: string, payload: FlightPayload) => {
  return cy
    .apiAs('planner', {
      method: 'POST',
      url: `/api/campaigns/${campaignId}/flights`,
      body: payload,
    })
    .then((response) => {
      expect(response.status).to.eq(201);
      return response.body as Campaign;
    });
});

Cypress.Commands.add('loginAs', (role: Role) => {
  cy.sessionFor(role).then((session) => {
    // The query makes this a full page load even when the app is already open.
    cy.visit(`/?as=${role}`, {
      onBeforeLoad(window) {
        window.sessionStorage.setItem('adboard.session', JSON.stringify(session));
      },
    });
  });
  cy.get('[data-cy="current-user"]').should('contain.text', `${role}@adboard.test`);
});

Cypress.Commands.add('expectFieldError', (field: string, message: string) => {
  return cy
    .get('[data-cy="form-error"]')
    .should('be.visible')
    .and('have.attr', 'data-field', field)
    .and('contain.text', message);
});
