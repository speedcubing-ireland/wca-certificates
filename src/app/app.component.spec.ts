import {TestBed} from '@angular/core/testing';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {provideHttpClient} from '@angular/common/http';
import {of} from 'rxjs';
import {AppComponent, parseUrlParams, tabNameToIndex, tabIndexToName} from './app.component';
import {PrintService} from '../common/print';
import {WCIF, Competition} from '../common/types';
import {EventWithPodium} from '../common/podium-data';
import {
  buildCompetitionCertificateData,
  CompetitionApiSources,
} from '../common/competition-certificate-data';
import type {Result as WcaApiResult} from '../wca-api/openapiClient';
import {Result} from '@wca/helpers/lib/models/result';
import {Event} from '@wca/helpers/lib/models/event';
import {Person} from '@wca/helpers';

// Mock pdfMake global
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).pdfMake = {
  fonts: {},
  createPdf: () => ({download: () => { /* noop */ }, open: () => { /* noop */ }, getBlob: () => { /* noop */ }})
};

function makeResult(ranking: number, best: number, average = 0, personId = 1): Result {
  return {ranking, best, average, personId, attempts: []} as Result;
}

function makeRound(results: Result[], format = 'a'): {results: Result[]; format: string; id: string} {
  return {results, format, id: 'r1'};
}

function makeEvent(id: string, rounds: ReturnType<typeof makeRound>[]): Event {
  return {id, rounds} as unknown as Event;
}

function makePerson(name: string, registrantId: number, countryIso2 = 'IE'): Person {
  return {name, registrantId, countryIso2, roles: [], registration: {status: 'accepted'}} as unknown as Person;
}

function makeEventWithPodium(id: string, rounds: ReturnType<typeof makeRound>[]): EventWithPodium {
  return {
    ...makeEvent(id, rounds),
    hasPodiumResults: false,
    podiumFormat: null,
    podiumSourceResults: [],
  };
}

function makeWcif(events: Event[] = [], persons: Person[] = []): WCIF {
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

function okApiData<T>(data: T) {
  return {data, outcome: 'ok' as const};
}

function makeApiSources(wcif: WCIF, competitionResults: WcaApiResult[] = []): CompetitionApiSources {
  return {
    wcif,
    livePodiums: okApiData([]),
    publishedPodiums: okApiData([]),
    competitionResults: okApiData(competitionResults),
    assignedNewcomerWcaIds: okApiData([]),
  };
}

function setCertificateData(component: AppComponent, wcif: WCIF, countries = '') {
  component.certificateData = buildCompetitionCertificateData(makeApiSources(wcif), countries);
  component.wcif = component.certificateData.wcif;
  component.events = component.certificateData.events;
}

describe('AppComponent', () => {
  let component: AppComponent;
  let httpMock: HttpTestingController;
  let mockPrintService: Partial<PrintService>;

  beforeEach(() => {
    localStorage.clear();

    mockPrintService = {
      podiumCertificateJson: '[]',
      podiumCertificateStyleJson: '{}',
      pageOrientation: 'landscape' as const,
      backgroundForPreviewOnly: true,
      countries: '',
      xOffset: 0,
      yOffset: 0,
      showLocalNames: false,
      background: null,
      defaultPodiumCertificateJson: '[]',
      defaultPodiumCertificateStyleJson: '{}',
      resetPodiumCertificateJson: () => { /* noop */ },
      resetPodiumCertificateStyleJson: () => { /* noop */ },
      printCertificatesAsPdf: jasmine.createSpy('printCertificatesAsPdf'),
      printCertificatesAsPreview: jasmine.createSpy('printCertificatesAsPreview'),
    };

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {provide: PrintService, useValue: mockPrintService},
      ]
    });

    httpMock = TestBed.inject(HttpTestingController);
    component = TestBed.createComponent(AppComponent).componentInstance;

    // Flush the initial getIrishCompetitions requests triggered by the constructor
    const apiBase = 'https://raw.githubusercontent.com/speedcubing-ireland/wca-analysis/api';
    httpMock.match(`${apiBase}/competitions/IE.json`).forEach(req => req.flush({items: []}));
    httpMock.match(`${apiBase}/competitions/GB.json`).forEach(req => req.flush({items: []}));
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });


  describe('printing actions', () => {
    beforeEach(() => {
      const event = makeEventWithPodium('333', [makeRound([])]);
      event.printCertificate = true;
      setCertificateData(component, makeWcif([event], [makePerson('Alice', 1)]));
    });

    it('should print certificates for selected events', () => {
      component.printCertificatesAsPdf();

      expect(mockPrintService.printCertificatesAsPdf).toHaveBeenCalled();
    });

    it('should preview certificates for selected events', () => {
      component.printCertificatesAsPreview();

      expect(mockPrintService.printCertificatesAsPreview).toHaveBeenCalled();
    });
  });

  describe('shouldShowBlankCertificatesNotice', () => {
    it('should return true when a selected event has no podium results', () => {
      const noResultsEvent = makeEventWithPodium('333', [makeRound([])]);
      noResultsEvent.hasPodiumResults = false;
      noResultsEvent.printCertificate = true;
      component.events = [noResultsEvent];

      expect(component.shouldShowBlankCertificatesNotice()).toBeTrue();
    });

    it('should return false when selected event has podium results', () => {
      const withResultsEvent = makeEventWithPodium('333', [makeRound([])]);
      withResultsEvent.hasPodiumResults = true;
      withResultsEvent.podiumSourceResults = [makeResult(1, 800)];
      withResultsEvent.printCertificate = true;
      component.events = [withResultsEvent];

      expect(component.shouldShowBlankCertificatesNotice()).toBeFalse();
    });
  });

  it('should apply an auto-loaded country filter before calculating newcomer podiums', () => {
    const wcif = makeWcif([
      makeEvent('333', [makeRound([
        makeResult(1, 700, 800, 1),
        makeResult(2, 800, 900, 2),
      ])]),
    ], [
      makePerson('US Newcomer', 1, 'US'),
      makePerson('Irish Newcomer', 2, 'IE'),
    ]);
    wcif.extensions = [{
      id: 'io.github.speedcubing_ireland.podiumTemplate',
      specUrl: 'test',
      data: {
        templateVersion: 2,
        podiumCertificateJson: '[]',
        podiumCertificateStyleJson: '{}',
        pageOrientation: 'landscape',
        backgroundForPreviewOnly: true,
        countries: 'IE',
        xOffset: 0,
        yOffset: 0,
      },
    }];

    component['processCompetitionSources'](makeApiSources(wcif));

    const newcomerState = component.certificateData?.unofficialPodiums[
      component.unofficialCertificateRows[0].id
    ];
    expect(mockPrintService.countries).toBe('IE');
    expect(newcomerState?.podium.map(result => result.personId)).toEqual([2]);
  });

  describe('categorizeCompetitions', () => {
    function makeCompetition(id: string, startDate: string, endDate: string): Competition {
      return {id, name: id, start_date: startDate, end_date: endDate, city: 'Dublin', country: 'Ireland'};
    }

    it('should categorize past, in-progress, and future competitions', () => {
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);

      component.competitionsToChooseFrom = [
        makeCompetition('Past', yesterday.toISOString().split('T')[0], yesterday.toISOString().split('T')[0]),
        makeCompetition('Current', today.toISOString().split('T')[0], today.toISOString().split('T')[0]),
        makeCompetition('Future', tomorrow.toISOString().split('T')[0], tomorrow.toISOString().split('T')[0])
      ];

      component.categorizeCompetitions();

      expect(component.pastCompetitions.length).toBe(1);
      expect(component.pastCompetitions[0].id).toBe('Past');
      expect(component.inProgressCompetitions.length).toBe(1);
      expect(component.inProgressCompetitions[0].id).toBe('Current');
      expect(component.futureCompetitions.length).toBe(1);
      expect(component.futureCompetitions[0].id).toBe('Future');
    });

    it('should treat multi-day competitions spanning today as in-progress', () => {
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);

      component.competitionsToChooseFrom = [
        makeCompetition('MultiDay', yesterday.toISOString().split('T')[0], tomorrow.toISOString().split('T')[0])
      ];

      component.categorizeCompetitions();

      expect(component.inProgressCompetitions.length).toBe(1);
      expect(component.pastCompetitions.length).toBe(0);
      expect(component.futureCompetitions.length).toBe(0);
    });

    it('should sort past competitions with most recent first', () => {
      const today = new Date();
      const twoDaysAgo = new Date(today);
      twoDaysAgo.setDate(today.getDate() - 2);
      const threeDaysAgo = new Date(today);
      threeDaysAgo.setDate(today.getDate() - 3);

      component.competitionsToChooseFrom = [
        makeCompetition('Older', threeDaysAgo.toISOString().split('T')[0], threeDaysAgo.toISOString().split('T')[0]),
        makeCompetition('Recent', twoDaysAgo.toISOString().split('T')[0], twoDaysAgo.toISOString().split('T')[0])
      ];

      component.categorizeCompetitions();

      expect(component.pastCompetitions[0].id).toBe('Recent');
      expect(component.pastCompetitions[1].id).toBe('Older');
    });

    it('should sort future competitions with soonest first', () => {
      const today = new Date();
      const twoDays = new Date(today);
      twoDays.setDate(today.getDate() + 2);
      const threeDays = new Date(today);
      threeDays.setDate(today.getDate() + 3);

      component.competitionsToChooseFrom = [
        makeCompetition('Later', threeDays.toISOString().split('T')[0], threeDays.toISOString().split('T')[0]),
        makeCompetition('Sooner', twoDays.toISOString().split('T')[0], twoDays.toISOString().split('T')[0])
      ];

      component.categorizeCompetitions();

      expect(component.futureCompetitions[0].id).toBe('Sooner');
      expect(component.futureCompetitions[1].id).toBe('Later');
    });

    it('should handle null competitionsToChooseFrom', () => {
      component.competitionsToChooseFrom = null;
      component.categorizeCompetitions();
      // Should not throw
      expect(component.inProgressCompetitions).toEqual([]);
    });
  });

  describe('logout', () => {
    it('should reset competition state when confirmed', () => {
      spyOn(window, 'confirm').and.returnValue(true);
      component.competitionId = 'Test2024';
      component.wcif = makeWcif();
      component.events = [makeEventWithPodium('333', [makeRound([])])];
      component.error = 'some error';
      component.loading = true;

      component.logout();

      expect(window.confirm).toHaveBeenCalled();
      expect(component.competitionId).toBe('');
      expect(component.wcif).toBeNull();
      expect(component.events).toEqual([]);
      expect(component.error).toBe('');
      expect(component.loading).toBe(false);
    });

    it('should not reset state when confirm is cancelled', () => {
      spyOn(window, 'confirm').and.returnValue(false);
      component.competitionId = 'Test2024';
      component.wcif = makeWcif();
      component.events = [makeEventWithPodium('333', [makeRound([])])];

      component.logout();

      expect(component.competitionId).toBe('Test2024');
      expect(component.wcif).not.toBeNull();
      expect(component.events.length).toBe(1);
    });

    it('should clear auth token when confirmed', () => {
      spyOn(window, 'confirm').and.returnValue(true);
      localStorage.setItem('wca_access_token', 'fake-token');

      component.logout();

      expect(localStorage.getItem('wca_access_token')).toBeNull();
    });
  });

  describe('formatCompetitionDate', () => {
    it('should format single-day competition', () => {
      const comp: Competition = {
        id: 'test', name: 'Test', start_date: '2024-03-15', end_date: '2024-03-15', city: 'Dublin', country: 'Ireland'
      };
      const result = component.formatCompetitionDate(comp);
      expect(result).toContain('Mar');
      expect(result).toContain('15');
      expect(result).not.toContain('-');
    });

    it('should format multi-day competition with date range', () => {
      const comp: Competition = {
        id: 'test', name: 'Test', start_date: '2024-03-15', end_date: '2024-03-17', city: 'Dublin', country: 'Ireland'
      };
      const result = component.formatCompetitionDate(comp);
      expect(result).toContain('-');
      expect(result).toContain('15');
      expect(result).toContain('17');
    });
  });

  describe('URL bookmarking', () => {
    let replaceStateSpy: jasmine.Spy;

    beforeEach(() => {
      replaceStateSpy = spyOn(history, 'replaceState');
    });

    describe('readUrlParams', () => {
      it('should set pending competition from URL search params', () => {
        component.readUrlParams('?competition=MyComp2024');
        expect(component.pendingNavigation?.competitionId).toBe('MyComp2024');
        expect(component.pendingNavigation?.tabIndex).toBe(0);
      });

      it('should set pending competition and tab from URL', () => {
        component.readUrlParams('?competition=MyComp2024&tab=customize');
        expect(component.pendingNavigation?.competitionId).toBe('MyComp2024');
        expect(component.pendingNavigation?.tabIndex).toBe(1);
      });

      it('should not set pending when no competition param', () => {
        component.readUrlParams('');
        expect(component.pendingNavigation).toBeNull();
      });

      it('should default to podium tab for unknown tab value', () => {
        component.readUrlParams('?competition=MyComp2024&tab=bogus');
        expect(component.pendingNavigation?.tabIndex).toBe(0);
      });
    });

    describe('applyPendingNavigation', () => {
      it('should load competition from pending params', () => {
        const wcif = makeWcif([makeEventWithPodium('333', [makeRound([])])], [makePerson('Alice', 1)]);
        spyOn(component.apiService, 'loadCompetitionApiSources').and.returnValue(of(makeApiSources(wcif)));
        component.pendingNavigation = { competitionId: 'PendingComp', tabIndex: 1 };

        component.applyPendingNavigation();

        expect(component.competitionId).toBe('PendingComp');
        expect(component.selectedTabIndex).toBe(1);
        expect(component.pendingNavigation).toBeNull();
        expect(component.apiService.loadCompetitionApiSources).toHaveBeenCalledWith('PendingComp');
      });

      it('should not navigate when no pending competition', () => {
        component.pendingNavigation = null;
        component.applyPendingNavigation();
        expect(component.competitionId).toBeFalsy();
      });

      it('should not navigate when competition is already loaded', () => {
        component.competitionId = 'AlreadyLoaded';
        component.pendingNavigation = { competitionId: 'PendingComp', tabIndex: 0 };

        component.applyPendingNavigation();

        expect(component.competitionId).toBe('AlreadyLoaded');
        expect(component.pendingNavigation).not.toBeNull();
      });
    });

    describe('updateUrl', () => {
      it('should set competition param in URL', () => {
        component.updateUrl('MyComp2024');
        expect(replaceStateSpy).toHaveBeenCalledWith(
          null, '',
          jasmine.stringContaining('competition=MyComp2024')
        );
      });

      it('should include tab param when tab is customize', () => {
        component.updateUrl('MyComp2024', 1);
        const url = replaceStateSpy.calls.mostRecent().args[2] as string;
        expect(url).toContain('competition=MyComp2024');
        expect(url).toContain('tab=customize');
      });

      it('should omit tab param for default podium tab', () => {
        component.updateUrl('MyComp2024', 0);
        const url = replaceStateSpy.calls.mostRecent().args[2] as string;
        expect(url).toContain('competition=MyComp2024');
        expect(url).not.toContain('tab=');
      });
    });

    describe('onTabChange', () => {
      it('should update selectedTabIndex and URL when competition is loaded', () => {
        component.competitionId = 'TestComp';
        component.onTabChange(1);
        expect(component.selectedTabIndex).toBe(1);
        expect(replaceStateSpy).toHaveBeenCalledWith(
          null, '',
          jasmine.stringContaining('tab=customize')
        );
      });

      it('should not update URL when no competition is loaded', () => {
        component.competitionId = '';
        component.onTabChange(1);
        expect(component.selectedTabIndex).toBe(1);
        expect(replaceStateSpy).not.toHaveBeenCalled();
      });
    });

    describe('handleCompetitionSelected', () => {
      beforeEach(() => {
        spyOn(component.apiService, 'loadCompetitionApiSources').and.returnValue(of(makeApiSources(makeWcif())));
      });

      it('should update URL when competition is selected', () => {
        component.handleCompetitionSelected('TestComp');
        expect(replaceStateSpy).toHaveBeenCalledWith(
          null, '',
          jasmine.stringContaining('competition=TestComp')
        );
      });

      it('should include current tab in URL', () => {
        component.selectedTabIndex = 1;
        component.handleCompetitionSelected('TestComp');
        const url = replaceStateSpy.calls.mostRecent().args[2] as string;
        expect(url).toContain('tab=customize');
      });
    });

    describe('clearUrlParams on logout', () => {
      it('should clear URL params and reset tab on logout', () => {
        spyOn(window, 'confirm').and.returnValue(true);
        component.competitionId = 'TestComp';
        component.selectedTabIndex = 1;

        component.logout();

        expect(component.selectedTabIndex).toBe(0);
        expect(replaceStateSpy).toHaveBeenCalled();
        const url = replaceStateSpy.calls.mostRecent().args[2] as string;
        expect(url).not.toContain('competition');
        expect(url).not.toContain('tab');
      });
    });
  });
});

describe('parseUrlParams', () => {
  it('should extract competition from URL search string', () => {
    const result = parseUrlParams('?competition=TestComp2024');
    expect(result.competitionId).toBe('TestComp2024');
    expect(result.tab).toBeNull();
  });

  it('should extract competition and tab', () => {
    const result = parseUrlParams('?competition=TestComp2024&tab=customize');
    expect(result.competitionId).toBe('TestComp2024');
    expect(result.tab).toBe('customize');
  });

  it('should return nulls when no params present', () => {
    const result = parseUrlParams('');
    expect(result.competitionId).toBeNull();
    expect(result.tab).toBeNull();
  });

  it('should return nulls for unrelated params', () => {
    const result = parseUrlParams('?foo=bar');
    expect(result.competitionId).toBeNull();
    expect(result.tab).toBeNull();
  });
});

describe('tabNameToIndex', () => {
  it('should return 0 for null', () => {
    expect(tabNameToIndex(null)).toBe(0);
  });

  it('should return 0 for "podium"', () => {
    expect(tabNameToIndex('podium')).toBe(0);
  });

  it('should return 1 for "customize"', () => {
    expect(tabNameToIndex('customize')).toBe(1);
  });

  it('should return 0 for unknown value', () => {
    expect(tabNameToIndex('unknown')).toBe(0);
  });
});

describe('tabIndexToName', () => {
  it('should return null for index 0 (podium is default, omit from URL)', () => {
    expect(tabIndexToName(0)).toBeNull();
  });

  it('should return "customize" for index 1', () => {
    expect(tabIndexToName(1)).toBe('customize');
  });

  it('should return null for out-of-range index', () => {
    expect(tabIndexToName(99)).toBeNull();
  });
});
