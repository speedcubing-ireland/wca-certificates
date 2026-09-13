import {Result} from '@wca/helpers/lib/models/result';
import type {Result as WcaApiResult} from '../wca-api/openapiClient';
import {WCIF} from './types';
import {bestResultsPerPerson, getPodiumWarning, podiumByRanking, rankResultsByFormat} from './podium';
import {
  buildPersonIndex,
  filterPodiumResults,
  mapApiResultsToPodiumResults,
  mapWcifResultsToPodiumResults,
  PodiumResult,
} from './podium-data';
import {getFirstRoundGroup, getRoundTypeId} from './rounds';

/** Internal id passed to PrintService with official event ids */
export const UNOFFICIAL_FASTEST_NEWCOMER_333_R1 = 'unofficial:fastest-newcomer-333-r1';

export interface UnofficialPodiumState {
  hasSource: boolean;
  format: string | null;
  podium: Result[];
}

export interface UnofficialCertificateDefinition {
  id: string;
  label: string;
  eventIdForFormat: string;
  certificateEventName: string;
  buildState: (
    wcif: WCIF,
    apiResults: WcaApiResult[],
    countriesFilter: string,
    assignedNewcomerWcaIds: string[] | null
  ) => UnofficialPodiumState;
}

export function isUnofficialCertificateId(id: string): boolean {
  return id.startsWith('unofficial:');
}

interface Newcomer333Source {
  format: string;
  results: PodiumResult[];
}

function getNewcomer333Source(
  wcif: WCIF,
  apiResults: WcaApiResult[]
): Newcomer333Source | null {
  const event = wcif.events.find(candidate => candidate.id === '333');
  const rounds = getFirstRoundGroup(event);
  const format = rounds[0]?.format;
  if (!event || !format) return null;

  const personIndex = buildPersonIndex(wcif);
  const wcifResults = mapWcifResultsToPodiumResults(
    rounds.flatMap(round => round.results ?? []),
    personIndex
  );
  const roundTypeIds = rounds.map((round, index) =>
    getRoundTypeId(round, index + 1, event.rounds.length));
  const publishedResults = mapApiResultsToPodiumResults(
    apiResults.filter(result =>
      result.event_id === '333' && roundTypeIds.includes(result.round_type_id)),
    personIndex
  );
  const results = (publishedResults.length ? publishedResults : wcifResults)
    .filter(result => result.best > 0);

  return results.length
    ? {format, results: bestResultsPerPerson(results, format)}
    : null;
}

function buildFastestNewcomer333State(
  wcif: WCIF,
  apiResults: WcaApiResult[],
  countriesFilter: string,
  assignedNewcomerWcaIds: string[] | null
): UnofficialPodiumState {
  if (assignedNewcomerWcaIds === null) {
    return {hasSource: false, format: null, podium: []};
  }
  const source = getNewcomer333Source(wcif, apiResults);
  if (!source) return {hasSource: false, format: null, podium: []};

  const personIndex = buildPersonIndex(wcif, assignedNewcomerWcaIds);
  const newcomers = source.results.filter(result => personIndex.isNewcomer(result.personId));
  const eligibleResults = filterPodiumResults(newcomers, countriesFilter);
  return {
    hasSource: true,
    format: source.format,
    podium: podiumByRanking(rankResultsByFormat(eligibleResults, source.format)),
  };
}

export const UNOFFICIAL_CERTIFICATE_DEFINITIONS: readonly UnofficialCertificateDefinition[] = [
  {
    id: UNOFFICIAL_FASTEST_NEWCOMER_333_R1,
    label: 'Fastest Newcomer (First Round)',
    eventIdForFormat: '333',
    certificateEventName: '3x3x3 Newcomer',
    buildState: buildFastestNewcomer333State,
  },
] as const;

export function getUnofficialCertificateDefinition(id: string): UnofficialCertificateDefinition | undefined {
  return UNOFFICIAL_CERTIFICATE_DEFINITIONS.find(definition => definition.id === id);
}

export function createUnofficialCertificateSelection(): Record<string, boolean> {
  return UNOFFICIAL_CERTIFICATE_DEFINITIONS.reduce<Record<string, boolean>>((selection, definition) => {
    selection[definition.id] = false;
    return selection;
  }, {});
}

export function buildUnofficialPodiumStates(
  wcif: WCIF,
  apiResults: WcaApiResult[],
  countriesFilter: string,
  assignedNewcomerWcaIds: string[] | null = []
): Record<string, UnofficialPodiumState> {
  return Object.fromEntries(
    UNOFFICIAL_CERTIFICATE_DEFINITIONS.map(definition => [
      definition.id,
      definition.buildState(wcif, apiResults, countriesFilter, assignedNewcomerWcaIds),
    ])
  );
}

export function getUnofficialWarningFromState(state: UnofficialPodiumState): string {
  return getPodiumWarning(state.podium.length);
}

export function shouldGenerateBlankUnofficialCertificatesFromState(
  state: UnofficialPodiumState
): boolean {
  return !state.hasSource || state.podium.length === 0;
}
