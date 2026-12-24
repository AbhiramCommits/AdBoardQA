import type {
  Campaign,
  CampaignPayload,
  FlightPayload,
  Role,
  UserSession,
} from './types';

declare global {
  namespace Cypress {
    interface Chainable {
      resetDb(): Chainable<{ ok: boolean; screens: number; campaigns: number }>;
      sessionFor(role: Role): Chainable<UserSession>;
      apiAs(
        role: Role,
        options: string | Partial<RequestOptions>,
      ): Chainable<Response<any>>;
      seedCampaign(payload?: Partial<CampaignPayload>, role?: Role): Chainable<Campaign>;
      apiCreateCampaign(
        payload?: Partial<CampaignPayload>,
        role?: Role,
      ): Chainable<Campaign>;
      apiAddFlight(campaignId: string, payload: FlightPayload): Chainable<Campaign>;
      loginAs(role: Role): Chainable<void>;
      expectFieldError(field: string, message: string): Chainable<JQuery<HTMLElement>>;
    }

    interface TestConfigOverrides {
      tags?: string | string[];
    }

    interface SuiteConfigOverrides {
      tags?: string | string[];
    }
  }
}

export {};
