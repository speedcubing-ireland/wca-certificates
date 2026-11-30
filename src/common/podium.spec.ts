import {PodiumResult, podiumByRanking, rankResultsByFormat, rankRoundGroupResults} from './podium';

function result(personId: number, best: number, average: number, ranking: number | null = null): PodiumResult {
  return {personId, best, average, ranking};
}

describe('podium ranking', () => {
  it('ranks a completed average ahead of a faster single without an average', () => {
    const ranked = rankResultsByFormat([
      result(1, 500, -1),
      result(2, 700, 800),
    ], 'a');

    expect(ranked.map(entry => entry.personId)).toEqual([2, 1]);
  });

  it('uses best rather than average for best-of formats', () => {
    const ranked = rankResultsByFormat([
      result(1, 2100, 2500),
      result(2, 2200, -1),
    ], '5');

    expect(ranked.map(entry => entry.personId)).toEqual([1, 2]);
  });

  it('breaks best-of ties on the average, like the WCA', () => {
    const ranked = rankResultsByFormat([
      result(1, 2100, -1),
      result(2, 2100, 2500),
      result(3, 2100, 2400),
    ], '3');

    expect(ranked.map(entry => [entry.personId, entry.ranking])).toEqual([[3, 1], [2, 2], [1, 3]]);
  });

  it('keeps one best result per person and preserves tied podium places', () => {
    const ranked = rankRoundGroupResults([
      result(1, 900, 1000),
      result(1, 800, 950),
      result(2, 800, 950),
      result(3, 1000, 1100),
      result(4, 1100, 1200),
    ], 'a');
    const podium = podiumByRanking(ranked);

    expect(podium.map(entry => [entry.personId, entry.ranking])).toEqual([
      [3, 3],
      [2, 1],
      [1, 1],
    ]);
    expect(podium.map(entry => entry.rankingAfterFiltering)).toEqual([3, 1, 1]);
  });
});
