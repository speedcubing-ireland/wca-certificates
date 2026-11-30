import {Person} from '@wca/helpers';
import {Event} from '@wca/helpers/lib/models/event';
import {Award, awardPodium, awardWarning, buildAwards, eventName, getAwardRoundIds} from './awards';
import {
  makeAward,
  makeEvent,
  makeLiveRound,
  makePerson,
  makePodiumResult,
  makePostedRound,
  makeSources,
  makeWcif,
  makeWcifResult,
  SourceOverrides,
} from '../testing/fixtures';

const DUAL = ['333-r1', '333-r2'];

function awardsOf(events: Event[], persons: Person[], overrides: SourceOverrides = {}): Award[] {
  return buildAwards(makeSources(makeWcif(events, persons), overrides));
}

function newcomerAward(event: Event, persons: Person[], overrides: SourceOverrides = {}): Award {
  return awardsOf([event], persons, overrides).find(award => !award.official)!;
}

const placings = (award: Award, countries = '') =>
  awardPodium(award, countries).reverse().map(result => [result.personId, result.average]);

const result = (personId: number, ranking: number, countryIso2 = 'IE') =>
  makePodiumResult(personId, ranking, {countryIso2});

describe('awards', () => {
  it('should name events without " Cube"', () => {
    expect(['333', '222', 'pyram', 'clock'].map(eventName)).toEqual(['3x3x3', '2x2x2', 'Pyraminx', 'Clock']);
  });

  describe('buildAwards', () => {
    it('should create a podium award per event, then the unofficial awards', () => {
      const awards = awardsOf([makeEvent('333', [{id: '333-r1'}]), makeEvent('222', [{id: '222-r1'}])], []);
      expect(awards.map(award => [award.id, award.label, award.official])).toEqual([
        ['333', '3x3x3', true],
        ['222', '2x2x2', true],
        ['fastest-newcomer-333', 'Fastest Newcomer (First Round)', false],
      ]);
    });

    it('should base podiums on the final round group', () => {
      const event = makeEvent('333', [
        {id: '333-r1', results: [makeWcifResult({personId: 1, best: 700, average: 800, ranking: 1})]},
        {id: '333-r2', results: [makeWcifResult({personId: 2, best: 900, average: 1000, ranking: 1})]},
      ]);
      expect(placings(awardsOf([event], [])[0])).toEqual([[2, 1000]]);
    });
  });

  describe('fastest newcomer', () => {
    it('should rank newcomers on live results from both halves of a Dual Round final', () => {
      const event = makeEvent('333', [
        {id: '333-r1', linkedRounds: DUAL},
        {id: '333-r2', linkedRounds: DUAL},
      ]);
      const persons = [
        makePerson('Experienced', 1, '2010OLD01'),
        makePerson('Newcomer A', 2, null),
        makePerson('Newcomer B', 3, null),
      ];
      const liveRounds = [
        makeLiveRound('333-r1', [
          {personId: 1, best: 700, average: 800, globalPos: 1},
          {personId: 2, best: 1500, average: 1600, globalPos: 3},
          {personId: 3, best: 1400, average: 1500, globalPos: 2},
        ]),
        makeLiveRound('333-r2', [
          {personId: 2, best: 1200, average: 1300, globalPos: 2},
          {personId: 3, best: 0, average: 0},
        ], 1),
      ];

      const award = newcomerAward(event, persons, {liveRounds});

      expect(placings(award)).toEqual([[2, 1300], [3, 1500]]);
      expect(award.inProgress).toBeTrue();
    });

    it('should use posted results over live results', () => {
      const award = newcomerAward(makeEvent('333', [{id: '333-r1'}]), [makePerson('New', 1, '2024NEWP01')], {
        postedRounds: [makePostedRound('333-r1', [{wcaId: '2024NEWP01', name: 'New', best: 900, average: 1000, globalPos: 1}])],
        liveRounds: [makeLiveRound('333-r1', [{personId: 1, best: 800, average: 950, globalPos: 1}])],
        assignedNewcomerWcaIds: ['2024NEWP01'],
      });

      expect(placings(award)).toEqual([[1, 1000]]);
      expect(award.inProgress).toBeFalse();
    });

    it('should not merge an ordinary second round into the newcomer podium', () => {
      const event = makeEvent('333', [
        {id: '333-r1', results: [makeWcifResult({personId: 1, best: 1800, average: 2000})]},
        {id: '333-r2', results: [makeWcifResult({personId: 1, best: 800, average: 1000})]},
      ]);

      expect(placings(newcomerAward(event, [makePerson('New', 1, null)]))).toEqual([[1, 2000]]);
    });

    it('should merge both halves of a first-round Dual Round followed by a final', () => {
      const event = makeEvent('333', [
        {id: '333-r1', linkedRounds: DUAL, results: [makeWcifResult({personId: 1, best: 900, average: 1000})]},
        {id: '333-r2', linkedRounds: DUAL, results: [makeWcifResult({personId: 1, best: 850, average: 950})]},
        {id: '333-r3', results: [makeWcifResult({personId: 1, best: 700, average: 800})]},
      ]);

      expect(placings(newcomerAward(event, [makePerson('New', 1, null)]))).toEqual([[1, 950]]);
    });

    it('should rank newcomers among themselves', () => {
      const event = makeEvent('333', [{id: '333-r1', results: [
        makeWcifResult({personId: 1, best: 700, average: 800, ranking: 1}),
        makeWcifResult({personId: 2, best: 600, average: 900, ranking: 2}),
      ]}]);

      const award = newcomerAward(event, [makePerson('Old', 1, '2010OLD01'), makePerson('New', 2, null)]);

      expect(award.results.map(entry => [entry.personId, entry.ranking])).toEqual([[2, 1]]);
    });

    it('should include newcomers whose WCA IDs were assigned during the competition', () => {
      const event = makeEvent('333', [{id: '333-r1', results: [makeWcifResult({personId: 1, best: 1800, average: 2000})]}]);

      const award = newcomerAward(event, [makePerson('New', 1, '2024NEW01')], {assignedNewcomerWcaIds: ['2024NEW01']});

      expect(placings(award)).toEqual([[1, 2000]]);
    });

    it('should not guess a newcomer podium when assigned IDs could not be verified', () => {
      const event = makeEvent('333', [{id: '333-r1', results: [makeWcifResult({personId: 1, best: 1800, average: 2000})]}]);

      const award = newcomerAward(event, [makePerson('Possibly New', 1, '2024NEW01')], {assignedNewcomerWcaIds: null});

      expect(award.results).toEqual([]);
      expect(award.inProgress).toBeFalse();
    });
  });

  describe('awardPodium', () => {
    it('should keep everyone tied for third place', () => {
      const tied = [result(1, 1), result(2, 2), result(3, 3), result(4, 3), result(5, 5)];
      expect(awardPodium(makeAward({results: tied}), '').map(entry => entry.personId)).toEqual([4, 3, 2, 1]);
    });

    it('should rank places among the competitors from the given countries', () => {
      const award = makeAward({results: [result(1, 1, 'US'), result(2, 2, 'GB'), result(3, 3), result(4, 4), result(5, 5)]});

      const podium = awardPodium(award, 'ie');

      expect(podium.map(entry => [entry.personId, entry.rankingAfterFiltering])).toEqual([[5, 3], [4, 2], [3, 1]]);
    });

    it('should accept several semicolon-separated countries', () => {
      const award = makeAward({results: [result(1, 1, 'IE'), result(2, 2, 'GB'), result(3, 3, 'US')]});
      expect(awardPodium(award, ' IE; gb ').map(entry => entry.countryIso2)).toEqual(['GB', 'IE']);
    });
  });

  describe('awardWarning', () => {
    it('should report podiums that are not exactly three places', () => {
      expect(awardWarning(makeAward(), '')).toBe('Not available yet');
      expect(awardWarning(makeAward({results: [result(1, 1), result(2, 2)]}), '')).toBe('Only 2 persons on the podium!');
      expect(awardWarning(makeAward({results: [result(1, 1), result(2, 2), result(3, 3)]}), '')).toBe('');
    });

    it('should warn that results are still being entered', () => {
      expect(awardWarning(makeAward({results: [result(1, 1), result(2, 2), result(3, 3)], inProgress: true}), ''))
        .toBe('Results still being entered');
      expect(awardWarning(makeAward({inProgress: true}), '')).toBe('Results still being entered · Not available yet');
    });
  });

  describe('getAwardRoundIds', () => {
    it('should list every final round group and the newcomer rounds once', () => {
      const wcif = makeWcif([
        makeEvent('333', [{id: '333-r1'}, {id: '333-r2'}]),
        makeEvent('222', [{id: '222-r1', linkedRounds: ['222-r1', '222-r2']}, {id: '222-r2', linkedRounds: ['222-r1', '222-r2']}]),
      ]);
      expect(getAwardRoundIds(wcif)).toEqual(['333-r2', '222-r1', '222-r2', '333-r1']);
    });
  });
});
