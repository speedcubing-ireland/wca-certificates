export interface PodiumResult {
  personId: number;
  ranking: number | null;
  best: number;
  average: number;
  countryIso2?: string;
  rankingAfterFiltering?: number;
}

function compareResultValues(a: number, b: number): number {
  const aSucceeded = a > 0;
  const bSucceeded = b > 0;
  if (aSucceeded !== bSucceeded) return aSucceeded ? -1 : 1;
  return aSucceeded ? a - b : 0;
}

function compareByFormat(a: PodiumResult, b: PodiumResult, format: string): number {
  return format === 'a' || format === 'm'
    ? compareResultValues(a.average, b.average) || compareResultValues(a.best, b.best)
    : compareResultValues(a.best, b.best) || compareResultValues(a.average, b.average);
}

function bestResultsPerPerson(results: PodiumResult[], format: string): PodiumResult[] {
  const seenPersonIds = new Set<number>();
  return [...results]
    .sort((a, b) => compareByFormat(a, b, format))
    .filter(result => {
      if (seenPersonIds.has(result.personId)) return false;
      seenPersonIds.add(result.personId);
      return true;
    });
}

export function rankResultsByFormat(results: PodiumResult[], format: string): PodiumResult[] {
  const sorted = [...results].sort((a, b) => compareByFormat(a, b, format));
  let ranking = 1;
  return sorted.map((result, index) => {
    if (index > 0 && compareByFormat(result, sorted[index - 1], format) !== 0) {
      ranking = index + 1;
    }
    return {...result, ranking};
  });
}

// The WCA's positions are preferred: times alone can't rank Head-to-Head rounds.
export function rankRoundGroupResults(results: PodiumResult[], format: string): PodiumResult[] {
  const perPerson = bestResultsPerPerson(results, format);
  return perPerson.every(result => (result.ranking ?? 0) > 0)
    ? [...perPerson].sort((a, b) => a.ranking! - b.ranking!)
    : rankResultsByFormat(perPerson, format);
}

export function getPodiumWarning(podiumLength: number): string {
  if (podiumLength === 0) return 'Not available yet';
  if (podiumLength < 3) return `Only ${podiumLength} ${podiumLength === 1 ? 'person' : 'persons'} on the podium!`;
  return podiumLength > 3 ? 'More than 3 persons on the podium!' : '';
}

const rankOf = (result: PodiumResult) => result.ranking ?? Infinity;

export function podiumByRanking(results: PodiumResult[]): PodiumResult[] {
  const sorted = [...results].sort((a, b) => rankOf(a) - rankOf(b));
  const podium = sorted.filter((result, index) => index < 3 || rankOf(result) === rankOf(sorted[2]));
  return podium
    .map(result => ({
      ...result,
      rankingAfterFiltering: podium.filter(other => rankOf(other) < rankOf(result)).length + 1,
    }))
    .reverse();
}
