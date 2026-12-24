import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSeedData } from '../src/seed.js';
import { Store } from '../src/store.js';
import { CAMPAIGN, FLIGHT } from './support.js';

const PLANNER = 'planner@adboard.test';
let folder: string;
let file: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'adboard-'));
  file = path.join(folder, 'data', 'db.json');
});

afterEach(() => fs.rmSync(folder, { recursive: true }));

describe('the file behind the store', () => {
  it('starts from the seed, creates the folder and leaves no temporary file', () => {
    new Store({ filePath: file });
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(createSeedData());
    expect(fs.readdirSync(path.dirname(file))).toEqual(['db.json']);
  });

  it('keeps every kind of change across a restart', () => {
    const store = new Store({ filePath: file });
    const reopened = () => new Store({ filePath: file }).getCampaign(id);
    const { id } = store.createCampaign(CAMPAIGN, PLANNER);
    expect(reopened()).toEqual(store.getCampaign(id));
    store.addFlight(id, FLIGHT, PLANNER);
    expect(reopened().flights).toHaveLength(1);
    store.deleteFlight(id, 'flt_new_1', PLANNER);
    expect(reopened().flights).toHaveLength(0);
    store.addFlight(id, FLIGHT, PLANNER);
    store.transition(id, 'submit', PLANNER);
    expect(reopened()).toEqual(store.getCampaign(id));

    store.reset();
    expect(new Store({ filePath: file }).listCampaigns()).toHaveLength(4);
  });

  it('continues the numbering after a restart', () => {
    new Store({ filePath: file }).createCampaign(CAMPAIGN, PLANNER);
    const second = new Store({ filePath: file }).createCampaign(CAMPAIGN, PLANNER);
    expect(second.id).toBe('cmp_new_2');
  });

  it.each(['{}', '{"screens":[]}', '{"campaigns":[]}'])('refuses %s', (content) => {
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, content);
    expect(() => new Store({ filePath: file })).toThrow(
      `Invalid database file at ${file}`,
    );
  });

  it('writes nothing without a path', () => {
    new Store().createCampaign(CAMPAIGN, PLANNER);
    expect(fs.readdirSync(folder)).toEqual([]);
  });
});

describe('data passed in and out', () => {
  it('does not let callers change the store through returned objects', () => {
    const data = createSeedData();
    const store = new Store({ data });
    data.campaigns.length = 0;
    const screens = store.listScreens();
    screens.length = 0;
    store.getCampaign('cmp_seed_pending').flights.length = 0;
    expect(store.listCampaigns()).toHaveLength(4);
    expect(store.listScreens()).toHaveLength(6);
    expect(store.getCampaign('cmp_seed_pending').flights).toHaveLength(2);
  });

  it('leaves out the metrics of a flight whose screen is gone', () => {
    const data = createSeedData();
    data.screens = data.screens.filter((screen) => screen.id !== 'scr_mall_01');
    const campaign = new Store({ data }).getCampaign('cmp_seed_pending');
    expect(campaign.flights).toHaveLength(2);
    expect(campaign.flightMetrics.map((metric) => metric.flightId)).toEqual([
      'flt_seed_001',
    ]);
  });

  it('compares creator and reviewer without case or spaces', () => {
    const store = new Store();
    const { id } = store.createCampaign(CAMPAIGN, ' Ana@Adboard.test ');
    store.addFlight(id, FLIGHT, PLANNER);
    store.transition(id, 'submit', PLANNER);
    expect(() => store.transition(id, 'approve', 'ana@adboard.TEST')).toThrow(
      'Reviewers cannot approve campaigns they created',
    );
  });
});
