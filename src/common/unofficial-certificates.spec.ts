import {Person} from '@wca/helpers';
import {WCIF} from './types';
import type {LiveRound, Result as WcaApiResult} from '../wca-api/openapiClient';
import type {CompetitionResults} from './podium-data';
import {
  UNOFFICIAL_CERTIFICATE_DEFINITIONS,
  buildUnofficialPodiumStates,
  createUnofficialCertificateSelection,
} from './unofficial-certificates';
import {Result} from '@wca/helpers/lib/models/result';
import {Event} from '@wca/helpers/lib/models/event';

function makeResult(overrides: Partial<Result> & {best?: number; average?: number} = {}): Result {
  return {
    personId: 1,
    ranking: 1,
    attempts: [],
    best: 0,
    average: 0,
    ...overrides
  } as Result;
}

function makeApiResult(overrides: Partial<WcaApiResult>): WcaApiResult {
  return {
    id: 1,
    pos: 1,
    best: 800,
    average: 900,
    name: 'New Person',
    country_iso2: 'IE',
    competition_id: 'Test2024',
    event_id: '333',
    round_type_id: '1',
    format_id: 'a',
    wca_id: '',
    attempts: [900],
    best_index: 0,
    worst_index: 0,
    regional_single_record: null,
    regional_average_record: null,
    ...overrides
  };
}

function makeResults(overrides: Partial<CompetitionResults> = {}): CompetitionResults {
  return {liveRounds: [], officialResults: [], publishedPodiums: [], ...overrides};
}

/** A live round where each competitor's registration id equals their registrant id. */
function makeLiveRound(id: string, results: {personId: number; best: number; average: number}[]): LiveRound {
  return {
    id,
    format: 'a',
    scrambleSetCount: 5,
    scrambleSets: [],
    extensions: [],
    round_id: 1,
    state_hash: '',
    competitors: results.map(result => ({
      id: result.personId,
      registrant_id: result.personId,
      user_id: result.personId,
      name: `Person ${result.personId}`,
      country_iso2: 'IE',
    })),
    results: results.map(result => ({
      registration_id: result.personId,
      best: result.best,
      average: result.average,
      global_pos: null,
      local_pos: null,
      round_wcif_id: id,
      single_record_tag: '',
      average_record_tag: '',
      advancing: false,
      advancing_questionable: false,
      attempts: [],
      last_attempt_entered_at: '',
    })),
  };
}

function makePerson(
  name: string,
  registrantId: number,
  wcaId: string | null | undefined,
  countryIso2 = 'IE'
): Person {
  return {name, registrantId, wcaId, countryIso2, roles: [], registration: {status: 'accepted'}} as Person;
}

function makeWcif(events: Event[], persons: Person[]): WCIF {
  return {
    id: 'Test2024',
    name: 'Test Competition 2024',
    shortName: 'Test 2024',
    persons,
    events,
    schedule: {},
    competitorLimit: null,
    extensions: []
  };
}

describe('unofficial-certificates', () => {
  describe('buildUnofficialPodiumStates', () => {
    it('should prefer live results across both halves of a Dual Round final', () => {
      const linkedRounds = ['333-r1', '333-r2'];
      const wcif = makeWcif([{
        id: '333',
        rounds: [
          {id: '333-r1', format: 'a', linkedRounds, results: []},
          {id: '333-r2', format: 'a', linkedRounds, results: []},
        ]
      } as unknown as Event], [
        makePerson('Experienced', 1, '2010OLD01'),
        makePerson('Newcomer A', 2, null),
        makePerson('Newcomer B', 3, null),
      ]);
      const liveRounds = [
        makeLiveRound('333-r1', [
          {personId: 1, best: 700, average: 800},
          {personId: 2, best: 1500, average: 1600},
          {personId: 3, best: 1400, average: 1500},
        ]),
        // Second half still in progress: Newcomer A improved, Newcomer B yet to compete
        makeLiveRound('333-r2', [
          {personId: 2, best: 1200, average: 1300},
          {personId: 3, best: 0, average: 0},
        ]),
      ];
      const staleOfficialResults = [makeApiResult({name: 'Newcomer B', average: 900, round_type_id: '1'})];

      const state = buildUnofficialPodiumStates(
        wcif,
        makeResults({liveRounds, officialResults: staleOfficialResults}),
        ''
      )[UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id];

      expect(state.podium.map(result => [result.personId, result.average])).toEqual([[3, 1500], [2, 1300]]);
    });

    it('should use live WCIF results for both halves of a Dual Round', () => {
      const persons = [
        makePerson('First', 1, null),
        makePerson('Second', 2, null),
        makePerson('Third', 3, null)
      ];
      const wcif = makeWcif([{
        id: '333',
        rounds: [
          {
            id: '333-r1',
            format: 'a',
            linkedRounds: ['333-r1', '333-r2'],
            results: [
              makeResult({personId: 1, best: 1800, average: 2000}),
              makeResult({personId: 2, best: 2800, average: 3000}),
            ],
          },
          {
            id: '333-r2',
            format: 'a',
            linkedRounds: ['333-r1', '333-r2'],
            results: [
              makeResult({personId: 1, best: 1400, average: 1500}),
              makeResult({personId: 3, best: 3800, average: 4000}),
            ],
          },
          {id: '333-r3', format: 'a', results: []},
        ]
      } as unknown as Event], persons);

      const state = buildUnofficialPodiumStates(wcif, makeResults(), '')[
        UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id
      ];

      expect(state.hasSource).toBeTrue();
      expect(state.format).toBe('a');
      expect(state.podium.map(result => result.personId)).toEqual([3, 2, 1]);
      expect(state.podium[2].average).toBe(1500);
    });

    it('should not merge an ordinary second round into the newcomer podium', () => {
      const wcif = makeWcif([{
        id: '333',
        rounds: [
          {
            id: '333-r1',
            format: 'a',
            results: [makeResult({personId: 1, best: 1800, average: 2000})],
          },
          {
            id: '333-r2',
            format: 'a',
            results: [makeResult({personId: 1, best: 800, average: 1000})],
          },
        ]
      } as unknown as Event], [makePerson('New', 1, null)]);

      const state = buildUnofficialPodiumStates(wcif, makeResults(), '')[
        UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id
      ];

      expect(state.podium[0].average).toBe(2000);
    });

    it('should prefer submitted results over live WCIF results', () => {
      const wcif = makeWcif([{
        id: '333',
        rounds: [{
          id: '333-r1',
          format: 'a',
          results: [makeResult({personId: 1, best: 1800, average: 2000})],
        }]
      } as unknown as Event], [makePerson('New', 1, null)]);
      const apiResults = [
        makeApiResult({name: 'New', best: 800, average: 1000, wca_id: '', round_type_id: 'f'})
      ];

      const state = buildUnofficialPodiumStates(wcif, makeResults({officialResults: apiResults}), '')[
        UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id
      ];

      expect(state.podium[0].average).toBe(1000);
    });

    it('should only include registrants without a WCA ID', () => {
      const persons = [
        makePerson('Old', 1, '2010OLD01'),
        makePerson('New', 2, null)
      ];
      const wcif = makeWcif([{
        id: '333',
        rounds: [{id: '333-r1', format: 'a', results: []}],
      } as unknown as Event], persons);
      const apiResults = [
        makeApiResult({name: 'Old', wca_id: '2010OLD01', best: 700, average: 800, pos: 1, round_type_id: 'f'}),
        makeApiResult({name: 'New', wca_id: '', best: 600, average: 700, pos: 2, round_type_id: 'f'})
      ];

      const states = buildUnofficialPodiumStates(wcif, makeResults({officialResults: apiResults}), '');
      const state = states[UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id];
      expect(state.podium.length).toBe(1);
      expect(state.podium[0].best).toBe(600);
      expect(state.format).toBe('a');
    });

    it('should respect countries filter', () => {
      const persons = [
        makePerson('IE', 1, null, 'IE'),
        makePerson('US', 2, null, 'US')
      ];
      const wcif = makeWcif([{
        id: '333',
        rounds: [{id: '333-r1', format: 'a', results: []}],
      } as unknown as Event], persons);
      const apiResults = [
        makeApiResult({name: 'IE', country_iso2: 'IE', best: 800, average: 900, pos: 1, round_type_id: 'f'}),
        makeApiResult({name: 'US', country_iso2: 'US', best: 900, average: 1000, pos: 2, round_type_id: 'f'})
      ];

      const states = buildUnofficialPodiumStates(wcif, makeResults({officialResults: apiResults}), 'IE');
      const state = states[UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id];
      expect(state.podium.length).toBe(1);
      expect((state.podium[0] as {countryIso2?: string}).countryIso2).toBe('IE');
    });

    it('should merge best results across first and second rounds', () => {
      const wcif = makeWcif([{
        id: '333',
        rounds: [
          {
            id: '333-r1',
            format: 'a',
            linkedRounds: ['333-r1', '333-r2'],
            results: [],
          },
          {id: '333-r2', format: 'a', linkedRounds: ['333-r1', '333-r2'], results: []},
          {id: '333-r3', format: 'a', results: []},
        ]
      } as unknown as Event], [
        makePerson('Old', 1, '2010OLD01'),
        makePerson('New', 2, null)
      ]);

      const apiResults = [
        makeApiResult({name: 'Old', wca_id: '2010OLD01', best: 700, average: 800, pos: 1}),
        makeApiResult({name: 'New', wca_id: '', best: 900, average: 1000, pos: 2, round_type_id: '1'}),
        makeApiResult({name: 'New', wca_id: '', best: 850, average: 950, pos: 1, round_type_id: '2'})
      ];

      const states = buildUnofficialPodiumStates(wcif, makeResults({officialResults: apiResults}), '');
      expect(states[UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id].podium[0].average).toBe(950);
    });

    it('should include final round results in a published two-round Dual Round', () => {
      const wcif = makeWcif([{
        id: '333',
        rounds: [
          {
            id: '333-r1',
            format: 'a',
            linkedRounds: ['333-r1', '333-r2'],
            results: [],
          },
          {id: '333-r2', format: 'a', linkedRounds: ['333-r1', '333-r2'], results: []},
        ]
      } as unknown as Event], [makePerson('New', 1, null)]);
      const apiResults = [
        makeApiResult({name: 'New', average: 2000, round_type_id: '1'}),
        makeApiResult({name: 'New', average: 1500, round_type_id: 'f'}),
      ];

      const state = buildUnofficialPodiumStates(wcif, makeResults({officialResults: apiResults}), '')[
        UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id
      ];

      expect(state.podium[0].average).toBe(1500);
    });

    it('should include newcomers whose WCA IDs were assigned during the competition', () => {
      const wcif = makeWcif([{
        id: '333',
        rounds: [{
          id: '333-r1',
          format: 'a',
          results: [makeResult({personId: 1, best: 1800, average: 2000})],
        }],
      } as unknown as Event], [makePerson('New', 1, '2024NEW01')]);

      const state = buildUnofficialPodiumStates(wcif, makeResults(), '', ['2024NEW01'])[
        UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id
      ];

      expect(state.podium.map(result => result.personId)).toEqual([1]);
    });

    it('should not guess a newcomer podium when assigned IDs could not be verified', () => {
      const wcif = makeWcif([{
        id: '333',
        rounds: [{
          id: '333-r1',
          format: 'a',
          results: [makeResult({personId: 1, best: 1800, average: 2000})],
        }],
      } as unknown as Event], [makePerson('Possibly New', 1, '2024NEW01')]);

      const state = buildUnofficialPodiumStates(wcif, makeResults(), '', null)[
        UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id
      ];

      expect(state.hasSource).toBeFalse();
      expect(state.podium).toEqual([]);
    });
  });

  describe('definitions', () => {
    it('should expose unofficial certificate definitions for the UI', () => {
      expect(UNOFFICIAL_CERTIFICATE_DEFINITIONS.length).toBeGreaterThan(0);
      expect(UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].label).toContain('Fastest Newcomer');
    });

    it('should create a disabled selection state for every unofficial certificate', () => {
      const selection = createUnofficialCertificateSelection();
      expect(Object.keys(selection)).toEqual(
        UNOFFICIAL_CERTIFICATE_DEFINITIONS.map(definition => definition.id)
      );
      expect(Object.values(selection)).toEqual(jasmine.arrayWithExactContents([false]));
    });
  });
});
