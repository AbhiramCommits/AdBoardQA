import { Router, type Request, type Response } from 'express';
import { requireRole, sessionUser } from '../auth.js';
import type { CampaignEvent } from '../domain/index.js';
import type { CreateCampaignInput, CreateFlightInput, Store } from '../store.js';

function stringField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function numberField(value: unknown): number {
  return typeof value === 'number' ? value : Number.NaN;
}

export function createCampaignsRouter(store: Store): Router {
  const router = Router();

  router.get('/', (_request, response) => {
    response.status(200).json({ campaigns: store.listCampaigns() });
  });

  router.post('/', (request, response) => {
    const body = request.body as Record<string, unknown>;
    const input: CreateCampaignInput = {
      name: stringField(body['name']),
      advertiser: stringField(body['advertiser']),
      budgetCents: numberField(body['budgetCents']),
      startDate: stringField(body['startDate']),
      endDate: stringField(body['endDate']),
    };
    const campaign = store.createCampaign(input, sessionUser(response).email);
    response.status(201).json(campaign);
  });

  router.get('/:id', (request, response) => {
    response.status(200).json(store.getCampaign(request.params['id'] ?? ''));
  });

  router.post('/:id/flights', (request, response) => {
    const body = request.body as Record<string, unknown>;
    const input: CreateFlightInput = {
      screenId: stringField(body['screenId']),
      startDate: stringField(body['startDate']),
      endDate: stringField(body['endDate']),
      dailyBudgetCents: numberField(body['dailyBudgetCents']),
    };
    const campaign = store.addFlight(
      request.params['id'] ?? '',
      input,
      sessionUser(response).email,
    );
    response.status(201).json(campaign);
  });

  router.delete('/:id/flights/:flightId', (request, response) => {
    const flightId = request.params['flightId'] ?? '';
    const campaign = store.deleteFlight(
      request.params['id'] ?? '',
      flightId,
      sessionUser(response).email,
    );
    response.status(200).json({ deletedFlightId: flightId, campaign });
  });

  const action =
    (event: CampaignEvent) =>
    (request: Request, response: Response): void => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const campaign = store.transition(
        request.params['id'] ?? '',
        event,
        sessionUser(response).email,
        stringField(body['reason']),
      );
      response.status(200).json(campaign);
    };

  router.post('/:id/submit', action('submit'));
  router.post('/:id/approve', requireRole('reviewer', 'admin'), action('approve'));
  router.post('/:id/reject', requireRole('reviewer', 'admin'), action('reject'));
  router.post('/:id/publish', action('publish'));

  return router;
}
