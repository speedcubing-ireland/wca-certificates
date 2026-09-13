import {Result} from '@wca/helpers/lib/models/result';
export function compareByFormat(
  a: Pick<Result, 'best' | 'average'>,
  b: Pick<Result, 'best' | 'average'>,
  format: string
): number {
  const averageRanked = format === 'a' || format === 'm';
  if (averageRanked) {
    const aHasAverage = a.average > 0;
    const bHasAverage = b.average > 0;
    if (aHasAverage !== bHasAverage) return aHasAverage ? -1 : 1;
    if (aHasAverage && a.average !== b.average) return a.average - b.average;
  }

  const aHasBest = a.best > 0;
  const bHasBest = b.best > 0;
  if (aHasBest !== bHasBest) return aHasBest ? -1 : 1;
  return aHasBest ? a.best - b.best : 0;
}

export function bestResultsPerPerson<T extends Result>(results: T[], format: string): T[] {
  const seenPersonIds = new Set<number>();
  return [...results]
    .sort((a, b) => compareByFormat(a, b, format))
    .filter(result => {
      if (seenPersonIds.has(result.personId)) return false;
      seenPersonIds.add(result.personId);
      return true;
    });
}

export function rankResultsByFormat<T extends Result>(results: T[], format: string): T[] {
  const sorted = [...results].sort((a, b) => compareByFormat(a, b, format));
  let ranking = 1;
  return sorted.map((result, index) => {
    if (index > 0 && compareByFormat(result, sorted[index - 1], format) !== 0) {
      ranking = index + 1;
    }
    return {...result, ranking};
  });
}

export function getPodiumWarning(podiumLength: number, includeOverflowWarning = false): string {
  switch (podiumLength) {
    case 0:
      return 'Not available yet';
    case 1:
      return 'Only 1 person on the podium!';
    case 2:
      return 'Only 2 persons on the podium!';
    default:
      return includeOverflowWarning && podiumLength > 3
        ? 'More than 3 persons on the podium!'
        : '';
  }
}

export function podiumByRanking<T extends Result>(results: T[]): T[] {
  if (results.length === 0) {
    return [];
  }

  const sorted = [...results].sort((a, b) => (a.ranking ?? Infinity) - (b.ranking ?? Infinity));

  const podium = sorted.slice(0, 3);
  if (podium.length === 3) {
    let index = 3;
    const thirdRanking = podium[2].ranking;
    while (index < sorted.length && sorted[index].ranking === thirdRanking) {
      podium.push(sorted[index]);
      index++;
    }
  }

  return podium
    .map(result => ({
      ...result,
      rankingAfterFiltering: podium.filter(other =>
        (other.ranking ?? Infinity) < (result.ranking ?? Infinity)
      ).length + 1,
    }))
    .reverse();
}
