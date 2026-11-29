import {Result} from '@wca/helpers/lib/models/result';
import type {Round} from '@wca/helpers/lib/models/round';
import {WCIF} from './types';
import {getPodiumWarning, podiumByRanking, rankResultsByFormat} from './podium';
import {
  buildPersonIndex,
  CompetitionResults,
  filterPodiumResults,
  getRankedRoundResults,
} from './podium-data';
import {getFirstRoundGroup} from './rounds';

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
  /** The rounds whose results this certificate is based on. */
  getRounds: (wcif: WCIF) => Round[];
  buildState: (
    wcif: WCIF,
    competitionResults: CompetitionResults,
    countriesFilter: string,
    assignedNewcomerWcaIds: string[] | null
  ) => UnofficialPodiumState;
}

export function isUnofficialCertificateId(id: string): boolean {
  return id.startsWith('unofficial:');
}

function getNewcomer333Rounds(wcif: WCIF): Round[] {
  return getFirstRoundGroup(wcif.events.find(event => event.id === '333'));
}

function buildFastestNewcomer333State(
  wcif: WCIF,
  competitionResults: CompetitionResults,
  countriesFilter: string,
  assignedNewcomerWcaIds: string[] | null
): UnofficialPodiumState {
  const noSource: UnofficialPodiumState = {hasSource: false, format: null, podium: []};
  const event = wcif.events.find(candidate => candidate.id === '333');
  if (!event || assignedNewcomerWcaIds === null) return noSource;

  const personIndex = buildPersonIndex(wcif, assignedNewcomerWcaIds);
  const source = getRankedRoundResults(event, getNewcomer333Rounds(wcif), competitionResults, personIndex);
  if (!source) return noSource;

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
    getRounds: getNewcomer333Rounds,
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
  competitionResults: CompetitionResults,
  countriesFilter: string,
  assignedNewcomerWcaIds: string[] | null = []
): Record<string, UnofficialPodiumState> {
  return Object.fromEntries(
    UNOFFICIAL_CERTIFICATE_DEFINITIONS.map(definition => [
      definition.id,
      definition.buildState(wcif, competitionResults, countriesFilter, assignedNewcomerWcaIds),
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
