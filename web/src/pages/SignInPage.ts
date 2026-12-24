import { ApiRequestError, signIn } from '../api';
import { clearFormError, errorMarkup, pageHeader, showFormError } from '../ui';

export function renderSignInPage(root: HTMLElement, onSignedIn: () => void): void {
  root.innerHTML = `
    ${pageHeader('Welcome', 'Sign in', 'Planners build campaigns, reviewers approve them.')}
    <form class="card" data-cy="sign-in-form" novalidate>
      <div class="field">
        <label for="email">Email</label>
        <input id="email" data-cy="email-input" type="email" autocomplete="username" />
      </div>
      <div class="field">
        <label for="password">Password</label>
        <input id="password" data-cy="password-input" type="password" autocomplete="current-password" />
      </div>
      ${errorMarkup()}
      <button class="button" type="submit" data-cy="sign-in">Sign in</button>
    </form>
  `;
  const valueOf = (id: string): string =>
    root.querySelector<HTMLInputElement>(`#${id}`)?.value ?? '';

  root.querySelector('form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    clearFormError(root);
    signIn(valueOf('email'), valueOf('password')).then(onSignedIn, (error: unknown) => {
      if (error instanceof ApiRequestError) {
        showFormError(root, error.payload.message, error.payload.field);
      } else {
        showFormError(root, 'Signing in did not work. Please try again.');
      }
    });
  });
}
