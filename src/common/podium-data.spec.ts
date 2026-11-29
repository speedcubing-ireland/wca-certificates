import {Event} from '@wca/helpers/lib/models/event';
import {Person} from '@wca/helpers';
import type {LiveRound, Result as WcaApiResult} from '../wca-api/openapiClient';
import {WCIF} from './types';
import {
  applyPodiumDataToEvents,
  CompetitionResults,
  buildEventPodiumData,
  buildPersonIndex,
  derivePodiumPlaces,
  filterPodiumResults,
  getEventPodiumWarning,
  PodiumResult,
} from './podium-data';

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

function makePerson(name: string, registrantId: number, wcaId: string | null = '2010OLD01'): Person {
  return {name, registrantId, wcaId, countryIso2: 'IE', roles: [], registration: {status: 'accepted'}} as Person;
}

function makePodiumResult(
  ranking: number,
  best: number,
  average = 0,
  personId = 1,
  countryIso2 = 'IE'
): PodiumResult {
  return {ranking, best, average, personId, attempts: [], countryIso2};
}

function makeApiResult(overrides: Partial<WcaApiResult>): WcaApiResult {
  return {
    id: 1,
    pos: 1,
    best: 800,
    average: 900,
    name: 'Competitor',
    country_iso2: 'IE',
    competition_id: 'Test2024',
    event_id: '333',
    round_type_id: 'f',
    format_id: 'a',
    wca_id: '2010COMP01',
    attempts: [900],
    best_index: 0,
    worst_index: 0,
    regional_single_record: null,
    regional_average_record: null,
    ...overrides,
  };
}

describe('podium-data', () => {
  it('should map live round results to registrants', () => {
    const liveRound: LiveRound = {
      id: '333-r3',
      format: 'a',
      results: [
        {
          registration_id: 10,
          best: 800,
          average: 900,
          global_pos: 1,
          local_pos: 1,
          round_wcif_id: '333-r3',
          single_record_tag: '',
          average_record_tag: '',
          advancing: true,
          advancing_questionable: false,
          attempts: [{value: 900, attempt_number: 1}],
          last_attempt_entered_at: '2026-01-01T00:00:00Z'
        }
      ],
      competitors: [{
        id: 10,
        registrant_id: 1,
        user_id: 1,
        name: 'Alice',
        country_iso2: 'IE'
      }],
      round_id: 1,
      state_hash: 'abc',
      scrambleSetCount: 1,
      scrambleSets: [],
      extensions: []
    };

    const event = {id: '333', rounds: [{id: '333-r3', format: 'a', results: []}]} as unknown as Event;
    const wcif = makeWcif([event], [makePerson('Alice', 1)]);
    const podiumData = buildEventPodiumData(
      event,
      makeResults({liveRounds: [liveRound]}),
      buildPersonIndex(wcif)
    );

    expect(podiumData.hasPodiumResults).toBeTrue();
    expect(podiumData.podiumFormat).toBe('a');
    expect(podiumData.podiumSourceResults[0].personId).toBe(1);
    expect(podiumData.podiumSourceResults[0].ranking).toBe(1);
  });

  it('should rank live results across both halves of a Dual Round final ahead of other sources', () => {
    const linkedRounds = ['333-r1', '333-r2'];
    const event = {
      id: '333',
      rounds: [
        {id: '333-r1', format: 'a', linkedRounds, results: []},
        {id: '333-r2', format: 'a', linkedRounds, results: []},
      ],
    } as unknown as Event;
    const persons = [makePerson('A', 1), makePerson('B', 2), makePerson('C', 3), makePerson('D', 4)];
    const liveRounds = [
      makeLiveRound('333-r1', [
        {personId: 1, best: 700, average: 800},
        {personId: 2, best: 750, average: 850},
        {personId: 3, best: 900, average: 1000},
      ]),
      makeLiveRound('333-r2', [
        {personId: 3, best: 600, average: 700},
        {personId: 4, best: 800, average: 900},
        {personId: 1, best: 0, average: 0},
      ]),
    ];

    const podiumData = buildEventPodiumData(
      event,
      makeResults({liveRounds, officialResults: [makeApiResult({name: 'D', wca_id: '2010OLD01', round_type_id: 'f', average: 500})]}),
      buildPersonIndex(makeWcif([event], persons))
    );

    expect(podiumData.podiumSourceResults.map(result => [result.personId, result.ranking, result.average])).toEqual([
      [3, 1, 700],
      [1, 2, 800],
      [2, 3, 850],
      [4, 4, 900],
    ]);
  });

  it('should fall back to submitted results when live rounds have no results', () => {
    const event = {id: '222', rounds: [{id: '222-r1', format: 'a', results: []}]} as unknown as Event;

    const podiumData = buildEventPodiumData(
      event,
      makeResults({
        liveRounds: [makeLiveRound('222-r1', [])],
        officialResults: [makeApiResult({name: 'Bob', wca_id: '2010BOB01', event_id: '222', average: 900})],
      }),
      buildPersonIndex(makeWcif([event], [makePerson('Bob', 2, '2010BOB01')]))
    );

    expect(podiumData.podiumSourceResults.map(result => result.personId)).toEqual([2]);
  });

  it('should fall back to published podiums when live and submitted results are unavailable', () => {
    const published = [makeApiResult({
      best: 700,
      average: 800,
      name: 'Bob',
      event_id: '222',
      wca_id: '2010BOB01',
    })];

    const wcif = makeWcif(
      [{id: '222', rounds: [{id: '222-r1', format: 'a', results: []}]} as Event],
      [makePerson('Bob', 2, '2010BOB01')]
    );
    const podiumData = buildEventPodiumData(
      wcif.events[0],
      makeResults({publishedPodiums: published}),
      buildPersonIndex(wcif)
    );

    expect(podiumData.hasPodiumResults).toBeTrue();
    expect(podiumData.podiumSourceResults[0].personId).toBe(2);
  });

  it('should prefer full submitted results over the submitted podium summary', () => {
    const persons = [
      makePerson('Summary Winner', 1, '2010SUMM01'),
      makePerson('Official Winner', 2, '2010OFFI01'),
    ];
    const event = {
      id: '222',
      rounds: [{id: '222-r1', format: 'a', results: []}],
    } as Event;
    const submittedPodium = [makeApiResult({
      name: 'Summary Winner',
      wca_id: '2010SUMM01',
      event_id: '222',
      average: 800,
    })];
    const submittedResults = [makeApiResult({
      name: 'Official Winner',
      wca_id: '2010OFFI01',
      event_id: '222',
      average: 900,
    })];

    const podiumData = buildEventPodiumData(
      event,
      makeResults({publishedPodiums: submittedPodium, officialResults: submittedResults}),
      buildPersonIndex(makeWcif([event], persons))
    );

    expect(podiumData.podiumSourceResults.map(result => result.personId)).toEqual([2]);
  });

  it('should combine and globally rank both WCIF halves of a Dual Round final', () => {
    const persons = [
      makePerson('First Half Winner', 1, '2010ONE01'),
      makePerson('Second Half Winner', 2, '2010TWO01'),
      makePerson('Repeated Competitor', 3, '2010THR01'),
    ];
    const event = {
      id: '222',
      rounds: [
        {
          id: '222-r1',
          format: 'a',
          linkedRounds: ['222-r1', '222-r2'],
          results: [
            makePodiumResult(1, 120, 220, 1),
            makePodiumResult(2, 140, 280, 3),
          ],
        },
        {
          id: '222-r2',
          format: 'a',
          linkedRounds: ['222-r1', '222-r2'],
          results: [
            makePodiumResult(1, 130, 240, 2),
            makePodiumResult(2, 110, 260, 3),
          ],
        },
      ],
    } as unknown as Event;

    const podiumData = buildEventPodiumData(
      event,
      makeResults(),
      buildPersonIndex(makeWcif([event], persons))
    );

    expect(podiumData.podiumSourceResults.map(result => [result.personId, result.ranking])).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
    expect(podiumData.podiumSourceResults.find(result => result.personId === 3)?.average).toBe(260);
  });

  it('should globally rerank published Dual Round podium results', () => {
    const persons = [
      makePerson('Lucas', 17, '2010LUCA01'),
      makePerson('Vihaan', 43, '2010VIH01'),
      makePerson('Adam', 26, '2010ADAM01'),
    ];
    const published = [
      makeApiResult({name: 'Adam', wca_id: '2010ADAM01', event_id: '222', round_type_id: 'f', pos: 2, best: 209, average: 305}),
      makeApiResult({name: 'Lucas', wca_id: '2010LUCA01', event_id: '222', round_type_id: '1', pos: 1, best: 109, average: 222}),
      makeApiResult({name: 'Vihaan', wca_id: '2010VIH01', event_id: '222', round_type_id: 'f', pos: 1, best: 212, average: 272}),
    ];
    const event = {id: '222', rounds: [{id: '222-r1', format: 'a', results: []}]} as unknown as Event;

    const podiumData = buildEventPodiumData(
      event,
      makeResults({publishedPodiums: published}),
      buildPersonIndex(makeWcif([event], persons))
    );

    expect(podiumData.podiumSourceResults.map(result => [result.personId, result.ranking])).toEqual([
      [17, 1],
      [43, 2],
      [26, 3],
    ]);
  });

  it('should use the WCIF round format when reranking published Dual Round results', () => {
    const persons = [
      makePerson('Ryan', 50, '2010RYAN01'),
      makePerson('Colm', 51, '2010COLM01'),
      makePerson('Simon', 3, '2010SIMO01'),
    ];
    const published = [
      makeApiResult({name: 'Simon', wca_id: '2010SIMO01', event_id: '333bf', round_type_id: 'f', format_id: '5', pos: 2, best: 3484, average: -1}),
      makeApiResult({name: 'Colm', wca_id: '2010COLM01', event_id: '333bf', round_type_id: '1', format_id: '5', pos: 2, best: 2393, average: -1}),
      makeApiResult({name: 'Ryan', wca_id: '2010RYAN01', event_id: '333bf', round_type_id: '1', format_id: '5', pos: 1, best: 2193, average: 2465}),
    ];
    const event = {id: '333bf', rounds: [{id: '333bf-r1', format: '5', results: []}]} as unknown as Event;

    const podiumData = buildEventPodiumData(
      event,
      makeResults({publishedPodiums: published}),
      buildPersonIndex(makeWcif([event], persons))
    );

    expect(podiumData.podiumSourceResults.map(result => [result.personId, result.ranking])).toEqual([
      [50, 1],
      [51, 2],
      [3, 3],
    ]);
  });

  it('should keep one globally ranked result when a published Dual Round contains the same person twice', () => {
    const person = makePerson('Lucas', 17, '2010LUCA01');
    const published = [
      makeApiResult({name: 'Lucas', wca_id: '2010LUCA01', event_id: '222', round_type_id: '1', pos: 1, best: 109, average: 222}),
      makeApiResult({name: 'Lucas', wca_id: '2010LUCA01', event_id: '222', round_type_id: 'f', pos: 1, best: 150, average: 250}),
    ];
    const event = {id: '222', rounds: [{id: '222-r1', format: 'a', results: []}]} as unknown as Event;

    const podiumData = buildEventPodiumData(
      event,
      makeResults({publishedPodiums: published}),
      buildPersonIndex(makeWcif([event], [person]))
    );

    expect(podiumData.podiumSourceResults.length).toBe(1);
    expect(podiumData.podiumSourceResults[0].average).toBe(222);
  });

  it('should use all WCIF finalists so a country podium is not limited to the global top three', () => {
    const persons = [
      makePerson('Global First', 1, '2010ONE01'),
      makePerson('Global Second', 2, '2010TWO01'),
      makePerson('Irish First', 3, '2010THR01'),
      makePerson('Irish Second', 4, '2010FOU01'),
      makePerson('Irish Third', 5, '2010FIV01'),
    ];
    persons[0].countryIso2 = 'US';
    persons[1].countryIso2 = 'GB';
    const event = {
      id: '333',
      rounds: [{
        id: '333-r1',
        format: 'a',
        results: [
          makePodiumResult(1, 700, 800, 1),
          makePodiumResult(2, 800, 900, 2),
          makePodiumResult(3, 900, 1000, 3),
          makePodiumResult(4, 1000, 1100, 4),
          makePodiumResult(5, 1100, 1200, 5),
        ],
      }],
    } as Event;
    const wcif = makeWcif([event], persons);

    const podiumData = buildEventPodiumData(
      event,
      makeResults(),
      buildPersonIndex(wcif)
    );
    const irishPodium = derivePodiumPlaces(podiumData.podiumSourceResults, 'ie');

    expect(irishPodium.map(result => result.personId)).toEqual([5, 4, 3]);
  });

  it('should attach podium data to wcif events immutably', () => {
    const wcif = makeWcif([{id: '333', rounds: []} as Event], []);
    const originalEvent = wcif.events[0];
    const events = applyPodiumDataToEvents(wcif, makeResults());
    expect(events[0].hasPodiumResults).toBeFalse();
    expect(events[0].id).toBe(originalEvent.id);
  });

  describe('filterPodiumResults', () => {
    it('should remove DNF results', () => {
      const filtered = filterPodiumResults([
        makePodiumResult(1, 800),
        makePodiumResult(2, -1),
        makePodiumResult(3, 0),
      ], '');
      expect(filtered.length).toBe(1);
    });

    it('should filter by country codes', () => {
      const filtered = filterPodiumResults([
        makePodiumResult(1, 800, 0, 1, 'IE'),
        makePodiumResult(2, 900, 0, 2, 'GB'),
        makePodiumResult(3, 1000, 0, 3, 'US'),
      ], 'IE;GB');
      expect(filtered.map(result => result.countryIso2)).toEqual(['IE', 'GB']);
    });
  });

  describe('derivePodiumPlaces', () => {
    it('should compute podium warnings from source results', () => {
      const warning = getEventPodiumWarning({
        hasPodiumResults: true,
        podiumSourceResults: [
          makePodiumResult(1, 800),
          makePodiumResult(2, 900),
        ],
      }, '');
      expect(warning).toBe('Only 2 persons on the podium!');
    });

    it('should derive podium places with country filtering', () => {
      const places = derivePodiumPlaces([
        makePodiumResult(1, 800, 0, 1, 'IE'),
        makePodiumResult(2, 900, 0, 2, 'GB'),
      ], 'IE');
      expect(places.length).toBe(1);
      expect(places[0].countryIso2).toBe('IE');
    });
  });
});
