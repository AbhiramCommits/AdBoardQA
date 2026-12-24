/** Page object for the sign-in form and the identity in the top bar. */
export class SignInPage {
  visit(): this {
    cy.visit('/');
    return this.expectForm();
  }

  signIn(email: string, password: string): this {
    cy.get('[data-cy="email-input"]').type(email);
    cy.get('[data-cy="password-input"]').type(password);
    cy.get('[data-cy="sign-in"]').click();
    return this;
  }

  signOut(): this {
    cy.get('[data-cy="sign-out"]').click();
    return this;
  }

  expectForm(): this {
    cy.get('[data-cy="sign-in-form"]').should('be.visible');
    cy.get('[data-cy="current-user"]').should('not.be.visible');
    return this;
  }

  expectSignedInAs(label: string): this {
    cy.get('[data-cy="current-user"]').should('be.visible').and('have.text', label);
    return this;
  }
}

export const signInPage = new SignInPage();
