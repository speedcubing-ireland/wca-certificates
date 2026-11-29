import type {LiveRound, Result as WcaApiResult} from '../wca-api/openapiClient';
import {WCIF, WcaApiLoadOutcome} from './types';
import {
  applyPodiumDataToEvents,
  CompetitionResults,
  EventWithPodium,
  getEventPodiumWarning,
} from './podium-data';
import {getFinalRoundGroup} from './rounds';
import {
  buildUnofficialPodiumStates,
  getUnofficialWarningFromState,
  shouldGenerateBlankUnofficialCertificatesFromState,
  UNOFFICIAL_CERTIFICATE_DEFINITIONS,
  UnofficialPodiumState,
} from './unofficial-certificates';

export interface CompetitionCertificateData {
  wcif: WCIF;
  events: EventWithPodium[];
  competitionResults: CompetitionResults;
  assignedNewcomerWcaIds: string[] | null;
  unofficialPodiums: Record<string, UnofficialPodiumState>;
  apiLoadErrors: string[];
}

export interface CompetitionApiSources {
  wcif: WCIF;
  liveRounds: WcaApiLoadOutcome<LiveRound[]>;
  publishedPodiums: WcaApiLoadOutcome<WcaApiResult[]>;
  competitionResults: WcaApiLoadOutcome<WcaApiResult[]>;
  assignedNewcomerWcaIds: WcaApiLoadOutcome<string[]>;
}

/** Rounds whose live results certificates need: every final round group plus unofficial sources. */
export function getCertificateRoundIds(wcif: WCIF): string[] {
  const rounds = [
    ...wcif.events.flatMap(getFinalRoundGroup),
    ...UNOFFICIAL_CERTIFICATE_DEFINITIONS.flatMap(definition => definition.getRounds(wcif)),
  ];
  return [...new Set(rounds.map(round => round.id))];
}

function collectApiLoadErrors(sources: Omit<CompetitionApiSources, 'wcif'>): string[] {
  const errors: string[] = [];
  if (sources.liveRounds.outcome === 'error') {
    errors.push('Failed to load live results');
  }
  if (sources.publishedPodiums.outcome === 'error') {
    errors.push('Failed to load published podiums');
  }
  if (sources.competitionResults.outcome === 'error') {
    errors.push('Failed to load competition results');
  }
  if (sources.assignedNewcomerWcaIds.outcome === 'error') {
    errors.push('Failed to verify assigned newcomer WCA IDs');
  }
  return errors;
}

export function buildCompetitionCertificateData(
  sources: CompetitionApiSources,
  countriesFilter: string
): CompetitionCertificateData {
  const competitionResults: CompetitionResults = {
    liveRounds: sources.liveRounds.data,
    officialResults: sources.competitionResults.data,
    publishedPodiums: sources.publishedPodiums.data,
  };
  const assignedNewcomerWcaIds = sources.assignedNewcomerWcaIds.outcome === 'ok'
    ? sources.assignedNewcomerWcaIds.data
    : null;

  return {
    wcif: sources.wcif,
    events: applyPodiumDataToEvents(sources.wcif, competitionResults),
    competitionResults,
    assignedNewcomerWcaIds,
    unofficialPodiums: buildUnofficialPodiumStates(
      sources.wcif,
      competitionResults,
      countriesFilter,
      assignedNewcomerWcaIds
    ),
    apiLoadErrors: collectApiLoadErrors(sources),
  };
}

export function applyCountriesFilter(
  data: CompetitionCertificateData,
  countriesFilter: string
): CompetitionCertificateData {
  return {
    ...data,
    unofficialPodiums: buildUnofficialPodiumStates(
      data.wcif,
      data.competitionResults,
      countriesFilter,
      data.assignedNewcomerWcaIds
    ),
  };
}

export function computeEventWarnings(
  events: EventWithPodium[],
  countriesFilter: string
): Record<string, string> {
  return Object.fromEntries(
    events.map(event => [
      event.id,
      getEventPodiumWarning(event, countriesFilter, true),
    ])
  );
}

export function computeUnofficialWarnings(
  unofficialPodiums: Record<string, UnofficialPodiumState>
): Record<string, string> {
  return Object.fromEntries(
    UNOFFICIAL_CERTIFICATE_DEFINITIONS.map(definition => [
      definition.id,
      getUnofficialWarningFromState(
        unofficialPodiums[definition.id] ?? emptyUnofficialPodiumState()
      ),
    ])
  );
}

export function shouldGenerateBlankUnofficialCertificates(
  unofficialId: string,
  unofficialPodiums: Record<string, UnofficialPodiumState>
): boolean {
  return shouldGenerateBlankUnofficialCertificatesFromState(
    unofficialPodiums[unofficialId] ?? emptyUnofficialPodiumState()
  );
}

function emptyUnofficialPodiumState(): UnofficialPodiumState {
  return {hasSource: false, format: null, podium: []};
}
