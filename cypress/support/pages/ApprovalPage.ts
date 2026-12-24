import type { CampaignStatus, Role } from '../types';

/** Page object for the approval / publish panel (steps 3 and 4 of the flow). */
export class ApprovalPage {
  visit(campaignId: string): this {
    cy.visit(`/#/campaigns/${campaignId}/review`);
    cy.get('[data-cy="approval-actions"]').should('be.visible');
    return this;
  }

  expectStatus(status: CampaignStatus): this {
    cy.get('[data-cy="campaign-status"]').should('have.attr', 'data-status', status);
    return this;
  }

  expectTitle(title: string): this {
    cy.get('[data-cy="campaign-title"]').should('have.text', title);
    return this;
  }

  clickSubmit(): this {
    cy.get('[data-cy="submit-approval"]').click();
    return this;
  }

  submitForApproval(): this {
    this.clickSubmit();
    this.expectStatus('pending_approval');
    return this;
  }

  expectWaitingForReviewer(): this {
    cy.get('[data-cy="needs-reviewer"]').should('be.visible');
    cy.get('[data-cy="approve"]').should('not.exist');
    cy.get('[data-cy="reject"]').should('not.exist');
    return this;
  }

  /** Signs in as somebody else and opens the same plan. */
  continueAs(role: Role, campaignId: string): this {
    cy.loginAs(role);
    return this.visit(campaignId);
  }

  clickApprove(): this {
    cy.get('[data-cy="approve"]').click();
    return this;
  }

  approve(): this {
    this.clickApprove();
    this.expectStatus('approved');
    return this;
  }

  typeRejectionReason(reason: string): this {
    cy.get('[data-cy="reject-reason"]').clear();
    cy.get('[data-cy="reject-reason"]').type(reason);
    return this;
  }

  clickReject(): this {
    cy.get('[data-cy="reject"]').click();
    return this;
  }

  reject(reason: string): this {
    this.typeRejectionReason(reason);
    this.clickReject();
    this.expectStatus('draft');
    return this;
  }

  expectRejection(reason: string): this {
    cy.get('[data-cy="last-rejection"]').should('contain.text', reason);
    return this;
  }

  clickPublish(): this {
    cy.get('[data-cy="publish"]').click();
    return this;
  }

  publish(): this {
    this.clickPublish();
    this.expectStatus('live');
    return this;
  }

  expectConflict(message: string): this {
    cy.get('[data-cy="conflict-message"]')
      .should('be.visible')
      .and('contain.text', message);
    return this;
  }

  expectLive(): this {
    cy.get('[data-cy="live-banner"]').should('contain.text', 'live');
    return this;
  }

  expectFieldError(field: string, message: string): this {
    cy.expectFieldError(field, message);
    return this;
  }
}

export const approvalPage = new ApprovalPage();
