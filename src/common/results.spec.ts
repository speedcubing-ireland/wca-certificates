import {Event} from '@wca/helpers/lib/models/event';
import {Person} from '@wca/helpers';
import {buildPersonIndex, getRankedRoundResults, RankedRoundResults} from './results';
import {getFinalRoundGroup} from './rounds';
import {
  makeCompetitionInfo,
  makeEvent,
  makeLiveRound,
  makePerson,
  makePostedRound,
  makeSources,
  makeWcif,
  makeWcifResult,
  SourceOverrides,
} from '../testing/fixtures';

const DUAL_FINAL = ['333-r1', '333-r2'];

function rankedOf(event: Event, persons: Person[], overrides: SourceOverrides = {}): RankedRoundResults | null {
  const wcif = makeWcif([event], persons);
  return getRankedRoundResults(getFinalRoundGroup(event), makeSources(wcif, overrides), buildPersonIndex(wcif));
}

const rankings = (ranked: RankedRoundResults | null) =>
  ranked?.results.map(result => [result.personId, result.ranking, result.average]);

describe('results', () => {
  describe('sources', () => {
    const persons = [makePerson('Alice', 1, '2010ALIC01'), makePerson('Bob', 2, '2010BOBB01')];
    const event = makeEvent('333', [{
      id: '333-r1',
      results: [makeWcifResult({personId: 2, best: 900, average: 1000, ranking: 1})],
    }]);
    const live = makeLiveRound('333-r1', [{personId: 1, best: 800, average: 900, globalPos: 1}]);
    const posted = makePostedRound('333-r1', [
      {wcaId: '2010BOBB01', name: 'Bob', best: 700, average: 800, globalPos: 1},
    ]);

    it('should use posted results over live and WCIF results', () => {
      expect(rankings(rankedOf(event, persons, {postedRounds: [posted], liveRounds: [live]}))).toEqual([[2, 1, 800]]);
    });

    it('should use live results over WCIF results', () => {
      expect(rankings(rankedOf(event, persons, {liveRounds: [live]}))).toEqual([[1, 1, 900]]);
    });

    it('should fall back to WCIF results when live rounds have no results', () => {
      expect(rankings(rankedOf(event, persons, {liveRounds: [makeLiveRound('333-r1', [])]}))).toEqual([[2, 1, 1000]]);
    });

    it('should have no results when no source has any', () => {
      expect(rankedOf(makeEvent('333', [{id: '333-r1'}]), persons)).toBeNull();
    });

    it('should map live competitors to registrants and their countries', () => {
      const liveRound = makeLiveRound('333-r1', [{personId: 1, best: 800, average: 900, globalPos: 1, countryIso2: 'GB'}]);
      expect(rankedOf(event, persons, {liveRounds: [liveRound]})?.results[0])
        .toEqual(jasmine.objectContaining({personId: 1, countryIso2: 'GB'}));
    });

    it('should match posted results to registrants by WCA ID, then by name', () => {
      const newcomerPersons = [makePerson('Alice', 1, '2010ALIC01'), makePerson('New Person', 2, null)];
      const postedRound = makePostedRound('333-r1', [
        {wcaId: '2010ALIC01', name: 'Alice Renamed', best: 700, average: 800, globalPos: 1},
        {wcaId: '2024NEWP01', name: 'New Person', best: 800, average: 900, globalPos: 2},
      ]);
      expect(rankedOf(event, newcomerPersons, {postedRounds: [postedRound]})?.results.map(result => result.personId))
        .toEqual([1, 2]);
    });
  });

  describe('ranking', () => {
    const persons = [1, 2, 3, 4].map(id => makePerson(`P${id}`, id, `2010PERS0${id}`));

    it('should rank a Dual Round on the WCA positions, keeping each person\'s better result', () => {
      const event = makeEvent('333', [
        {id: '333-r1', linkedRounds: DUAL_FINAL},
        {id: '333-r2', linkedRounds: DUAL_FINAL},
      ]);
      const liveRounds = [
        makeLiveRound('333-r1', [
          {personId: 1, best: 700, average: 800, globalPos: 2},
          {personId: 2, best: 750, average: 850, globalPos: 3},
          {personId: 3, best: 900, average: 1000, globalPos: 1},
        ]),
        makeLiveRound('333-r2', [
          {personId: 3, best: 600, average: 700, globalPos: 1},
          {personId: 4, best: 800, average: 900, globalPos: 4},
        ]),
      ];

      expect(rankings(rankedOf(event, persons, {liveRounds}))).toEqual([
        [3, 1, 700],
        [1, 2, 800],
        [2, 3, 850],
        [4, 4, 900],
      ]);
    });

    it('should keep posted Head-to-Head positions even where the times disagree', () => {
      const postedRound = makePostedRound('333-r1', [
        {wcaId: '2010PERS01', name: 'P1', best: 900, average: 0, globalPos: 1},
        {wcaId: '2010PERS02', name: 'P2', best: 700, average: 0, globalPos: 2},
      ], 'head_to_head');

      expect(rankedOf(makeEvent('333', [{id: '333-r1'}]), persons, {postedRounds: [postedRound]})
        ?.results.map(result => [result.personId, result.ranking])).toEqual([[1, 1], [2, 2]]);
    });

    it('should rank by format when the source has no positions', () => {
      const event = makeEvent('333', [
        {id: '333-r1', linkedRounds: DUAL_FINAL, results: [
          makeWcifResult({personId: 1, best: 120, average: 220}),
          makeWcifResult({personId: 3, best: 140, average: 280}),
        ]},
        {id: '333-r2', linkedRounds: DUAL_FINAL, results: [
          makeWcifResult({personId: 2, best: 130, average: 240}),
          makeWcifResult({personId: 3, best: 110, average: 260}),
        ]},
      ]);

      expect(rankings(rankedOf(event, persons))).toEqual([
        [1, 1, 220],
        [2, 2, 240],
        [3, 3, 260],
      ]);
    });

    it('should use the WCIF round format', () => {
      const event = makeEvent('333bf', [{id: '333bf-r1', format: '3', results: [
        makeWcifResult({personId: 1, best: 2400, average: -1}),
        makeWcifResult({personId: 2, best: 2200, average: 2500}),
      ]}]);

      expect(rankedOf(event, persons)?.results.map(result => result.personId)).toEqual([2, 1]);
    });

    it('should leave out unsuccessful results', () => {
      const event = makeEvent('333', [{id: '333-r1', results: [
        makeWcifResult({personId: 1, best: 800, average: 900}),
        makeWcifResult({personId: 2, best: -1, average: -1}),
      ]}]);
      expect(rankedOf(event, persons)?.results.map(result => result.personId)).toEqual([1]);
    });
  });

  describe('progress', () => {
    const persons = [makePerson('A', 1, null), makePerson('B', 2, null)];
    const dualFinal = makeEvent('333', [
      {id: '333-r1', linkedRounds: DUAL_FINAL},
      {id: '333-r2', linkedRounds: DUAL_FINAL},
    ]);
    const firstHalf = makeLiveRound('333-r1', [
      {personId: 1, best: 700, average: 800, globalPos: 1},
      {personId: 2, best: 800, average: 900, globalPos: 2},
    ]);
    const unfinishedSecondHalf = makeLiveRound('333-r2', [
      {personId: 1, best: 650, average: 750, globalPos: 1},
      {personId: 2, best: 0, average: 0},
    ], 1);

    it('should be in progress while a live round has competitors left to finish', () => {
      expect(rankedOf(dualFinal, persons, {liveRounds: [firstHalf, unfinishedSecondHalf]})?.inProgress).toBeTrue();
    });

    it('should be in progress while the other half of a Dual Round has not started', () => {
      expect(rankedOf(dualFinal, persons, {liveRounds: [firstHalf, makeLiveRound('333-r2', [])]})?.inProgress).toBeTrue();
    });

    it('should be finished once every live round is complete', () => {
      const secondHalf = makeLiveRound('333-r2', [{personId: 1, best: 650, average: 750, globalPos: 1}]);
      expect(rankedOf(dualFinal, persons, {liveRounds: [firstHalf, secondHalf]})?.inProgress).toBeFalse();
    });

    it('should not be in progress once the competition is over, even with no-shows', () => {
      expect(rankedOf(dualFinal, persons, {
        liveRounds: [firstHalf, unfinishedSecondHalf],
        competition: makeCompetitionInfo('results_pending'),
      })?.inProgress).toBeFalse();
    });

    it('should never be in progress for posted results', () => {
      const postedRound = makePostedRound('333-r1', [{wcaId: '2024AAAA01', name: 'A', best: 700, average: 800, globalPos: 1}]);
      expect(rankedOf(makeEvent('333', [{id: '333-r1'}]), persons, {postedRounds: [postedRound]})?.inProgress).toBeFalse();
    });

    it('should be in progress while a WCIF round has competitors without attempts', () => {
      const event = makeEvent('333', [{id: '333-r1', results: [
        makeWcifResult({personId: 1, best: 700, average: 800, ranking: 1}),
        makeWcifResult({personId: 2, best: 0, average: 0}),
      ]}]);
      expect(rankedOf(event, persons)?.inProgress).toBeTrue();
    });
  });
});
