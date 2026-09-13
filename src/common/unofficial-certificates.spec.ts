import {Person} from '@wca/helpers';
import {WCIF} from './types';
import type {Result as WcaApiResult} from '../wca-api/openapiClient';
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
            advancementCondition: {type: 'percent', level: 100},
            results: [
              makeResult({personId: 1, best: 1800, average: 2000}),
              makeResult({personId: 2, best: 2800, average: 3000}),
            ],
          },
          {
            id: '333-r2',
            format: 'a',
            advancementCondition: {type: 'ranking', level: 20},
            results: [
              makeResult({personId: 1, best: 1400, average: 1500}),
              makeResult({personId: 3, best: 3800, average: 4000}),
            ],
          },
          {id: '333-r3', format: 'a', results: []},
        ]
      } as unknown as Event], persons);

      const state = buildUnofficialPodiumStates(wcif, [], '')[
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
            advancementCondition: {type: 'ranking', level: 20},
            results: [makeResult({personId: 1, best: 1800, average: 2000})],
          },
          {
            id: '333-r2',
            format: 'a',
            results: [makeResult({personId: 1, best: 800, average: 1000})],
          },
        ]
      } as unknown as Event], [makePerson('New', 1, null)]);

      const state = buildUnofficialPodiumStates(wcif, [], '')[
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

      const state = buildUnofficialPodiumStates(wcif, apiResults, '')[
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

      const states = buildUnofficialPodiumStates(wcif, apiResults, '');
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

      const states = buildUnofficialPodiumStates(wcif, apiResults, 'IE');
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
            advancementCondition: {type: 'percent', level: 100},
            results: [],
          },
          {id: '333-r2', format: 'a', results: []},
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

      const states = buildUnofficialPodiumStates(wcif, apiResults, '');
      expect(states[UNOFFICIAL_CERTIFICATE_DEFINITIONS[0].id].podium[0].average).toBe(950);
    });

    it('should include final round results in a published two-round Dual Round', () => {
      const wcif = makeWcif([{
        id: '333',
        rounds: [
          {
            id: '333-r1',
            format: 'a',
            advancementCondition: {type: 'percent', level: 100},
            results: [],
          },
          {id: '333-r2', format: 'a', results: []},
        ]
      } as unknown as Event], [makePerson('New', 1, null)]);
      const apiResults = [
        makeApiResult({name: 'New', average: 2000, round_type_id: '1'}),
        makeApiResult({name: 'New', average: 1500, round_type_id: 'f'}),
      ];

      const state = buildUnofficialPodiumStates(wcif, apiResults, '')[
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

      const state = buildUnofficialPodiumStates(wcif, [], '', ['2024NEW01'])[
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

      const state = buildUnofficialPodiumStates(wcif, [], '', null)[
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
