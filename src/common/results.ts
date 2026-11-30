import type {Round} from '@wca/helpers/lib/models/round';
import type {LiveRound, V1CompetitionInfo, V1CompetitionRound} from '../wca-api';
import {PodiumResult, rankRoundGroupResults} from './podium';
import {WCIF} from './types';

export interface CompetitionSources {
  wcif: WCIF;
  competition: V1CompetitionInfo | null;
  postedRounds: V1CompetitionRound[];
  liveRounds: LiveRound[];
  assignedNewcomerWcaIds: string[] | null;
}

// After a competition, rounds with no-shows never look complete, so only running ones can be in progress.
function isCompetitionRunning(competition: V1CompetitionInfo | null): boolean {
  return !competition || competition.status === 'announced';
}

export interface PersonIndex {
  registrantIdOf(wcaId: string, name: string): number | undefined;
  countryOf(registrantId: number): string | undefined;
  isNewcomer(registrantId: number): boolean;
}

export function buildPersonIndex(wcif: WCIF, assignedNewcomerWcaIds: readonly string[] = []): PersonIndex {
  const byRegistrantId = new Map(wcif.persons.map(person => [person.registrantId, person]));
  const byWcaId = new Map(wcif.persons.filter(person => person.wcaId).map(person => [person.wcaId, person]));
  const byName = new Map(wcif.persons.map(person => [person.name, person]));
  const assignedNewcomers = new Set(assignedNewcomerWcaIds);

  return {
    registrantIdOf: (wcaId, name) => (byWcaId.get(wcaId) ?? byName.get(name))?.registrantId,
    countryOf: registrantId => byRegistrantId.get(registrantId)?.countryIso2,
    isNewcomer: registrantId => {
      const person = byRegistrantId.get(registrantId);
      return !!person && (!person.wcaId || assignedNewcomers.has(person.wcaId));
    },
  };
}

function mapPostedResults(round: V1CompetitionRound, persons: PersonIndex): PodiumResult[] {
  return round.results.flatMap(result => {
    const personId = persons.registrantIdOf(result.wca_id, result.name);
    return personId ? [{
      personId,
      ranking: result.global_pos,
      best: result.best,
      average: result.average,
      countryIso2: result.country_iso2,
    }] : [];
  });
}

function mapLiveResults(liveRound: LiveRound): PodiumResult[] {
  const competitors = new Map(liveRound.competitors.map(competitor => [competitor.id, competitor]));
  return liveRound.results.flatMap(result => {
    const competitor = competitors.get(result.registration_id);
    return competitor ? [{
      personId: competitor.registrant_id,
      ranking: result.global_pos,
      best: result.best,
      average: result.average,
      countryIso2: competitor.country_iso2,
    }] : [];
  });
}

interface SourceResults {
  results: PodiumResult[];
  inProgress: boolean;
}

type RoundResultsSource = (rounds: Round[]) => SourceResults;

function postedResultsSource(postedRounds: V1CompetitionRound[], persons: PersonIndex): RoundResultsSource {
  const byId = new Map(postedRounds.map(round => [round.wcif_id, round]));
  return rounds => ({
    results: rounds.flatMap(round => {
      const postedRound = byId.get(round.id);
      return postedRound ? mapPostedResults(postedRound, persons) : [];
    }),
    inProgress: false,
  });
}

function liveResultsSource(liveRounds: LiveRound[]): RoundResultsSource {
  const byId = new Map(liveRounds.map(liveRound => [liveRound.id, liveRound]));
  return rounds => {
    const roundsLive = rounds.map(round => byId.get(round.id));
    return {
      results: roundsLive.flatMap(liveRound => liveRound ? mapLiveResults(liveRound) : []),
      inProgress: roundsLive.some(liveRound =>
        !liveRound?.results.length || liveRound.completed_competitors < liveRound.results.length),
    };
  };
}

function wcifResultsSource(persons: PersonIndex): RoundResultsSource {
  return rounds => ({
    results: rounds.flatMap(round => round.results ?? []).map(result => ({
      personId: result.personId,
      ranking: result.ranking,
      best: result.best,
      average: result.average,
      countryIso2: persons.countryOf(result.personId),
    })),
    inProgress: rounds.some(round =>
      !round.results?.length || round.results.some(result => !result.attempts.length)),
  });
}

export interface RankedRoundResults {
  results: PodiumResult[];
  inProgress: boolean;
}

export function getRankedRoundResults(
  rounds: Round[],
  sources: CompetitionSources,
  persons: PersonIndex
): RankedRoundResults | null {
  const format = rounds[0]?.format;
  if (!format) return null;

  for (const source of [
    postedResultsSource(sources.postedRounds, persons),
    liveResultsSource(sources.liveRounds),
    wcifResultsSource(persons),
  ]) {
    const {results, inProgress} = source(rounds);
    const succeeded = results.filter(result => result.best > 0);
    if (succeeded.length) {
      return {
        results: rankRoundGroupResults(succeeded, format),
        inProgress: inProgress && isCompetitionRunning(sources.competition),
      };
    }
  }
  return null;
}
