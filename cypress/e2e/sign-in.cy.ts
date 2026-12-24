import { approvalPage } from '../support/pages/ApprovalPage';
import { campaignListPage } from '../support/pages/CampaignListPage';
import { signInPage } from '../support/pages/SignInPage';

describe('Sign-in and roles', () => {
  beforeEach(() => {
    cy.resetDb();
  });

  it('signs in through the form and out again', { tags: ['@smoke'] }, () => {
    signInPage.visit().signIn('planner@adboard.test', 'planner-demo-password');
    signInPage.expectSignedInAs('planner@adboard.test (planner)');
    campaignListPage.expectCampaignCount(4);

    signInPage.signOut().expectForm();
    cy.reload();
    signInPage.expectForm();
  });

  it('refuses a wrong password', { tags: ['@regression'] }, () => {
    signInPage.visit().signIn('planner@adboard.test', 'guess');
    cy.expectFieldError('password', 'Email or password is wrong');
    signInPage.expectForm();
  });

  it('refuses every data endpoint without a session', { tags: ['@regression'] }, () => {
    const requests: Array<[string, string]> = [
      ['GET', '/api/screens'],
      ['GET', '/api/campaigns'],
      ['GET', '/api/campaigns/cmp_seed_draft'],
      ['POST', '/api/campaigns'],
      ['POST', '/api/campaigns/cmp_seed_draft/flights'],
      ['DELETE', '/api/campaigns/cmp_seed_pending/flights/flt_seed_001'],
      ['POST', '/api/campaigns/cmp_seed_draft/submit'],
      ['POST', '/api/campaigns/cmp_seed_pending/approve'],
      ['POST', '/api/campaigns/cmp_seed_pending/reject'],
      ['POST', '/api/campaigns/cmp_seed_approved/publish'],
    ];
    for (const [method, url] of requests) {
      cy.request({
        method,
        url,
        // The headers that used to decide who somebody was.
        headers: { 'x-user': 'admin@adboard.test', 'x-reviewer': 'admin@adboard.test' },
        failOnStatusCode: false,
      }).then((response) => {
        expect(response.status, `${method} ${url}`).to.eq(401);
        expect(response.body.error.code).to.eq('SIGN_IN_REQUIRED');
      });
    }
    cy.apiAs('planner', '/api/campaigns/cmp_seed_pending').then(({ body }) => {
      expect(body.status).to.eq('pending_approval');
      expect(body.flights).to.have.length(2);
    });
  });

  it(
    'does not let a planner approve by forging the reviewer',
    { tags: ['@regression'] },
    () => {
      cy.apiAs('planner', {
        method: 'POST',
        url: '/api/campaigns/cmp_seed_pending/approve',
        headers: { 'x-reviewer': 'reviewer@adboard.test' },
        body: { reviewer: 'reviewer@adboard.test' },
        failOnStatusCode: false,
      }).then((response) => {
        expect(response.status).to.eq(403);
        expect(response.body.error.code).to.eq('ROLE_REQUIRED');
      });
      cy.apiAs('planner', '/api/campaigns/cmp_seed_pending')
        .its('body.status')
        .should('eq', 'pending_approval');
    },
  );

  it('refuses a token whose role was edited', { tags: ['@regression'] }, () => {
    cy.sessionFor('planner').then(({ token }) => {
      const [payload = '', signature] = token.split('.');
      const claims = JSON.parse(atob(payload)) as { role: string };
      const edited = btoa(JSON.stringify({ ...claims, role: 'admin' })).replace(
        /=+$/,
        '',
      );
      cy.request({
        method: 'POST',
        url: '/api/campaigns/cmp_seed_pending/approve',
        headers: { Authorization: `Bearer ${edited}.${signature}` },
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 401);
    });
  });

  it('shows a planner no approval buttons', { tags: ['@regression'] }, () => {
    cy.loginAs('planner');
    approvalPage.visit('cmp_seed_pending').expectWaitingForReviewer();
  });

  it(
    'returns to the sign-in form when the session is no longer accepted',
    { tags: ['@regression'] },
    () => {
      cy.loginAs('planner');
      campaignListPage.visit();
      cy.window().then((window) => {
        const session = JSON.parse(
          window.sessionStorage.getItem('adboard.session') ?? '{}',
        ) as object;
        window.sessionStorage.setItem(
          'adboard.session',
          JSON.stringify({ ...session, token: 'expired.token' }),
        );
      });
      campaignListPage.startNewCampaign();
      cy.get('[data-cy="nav-campaigns"]').click();
      signInPage.expectForm();
    },
  );
});
