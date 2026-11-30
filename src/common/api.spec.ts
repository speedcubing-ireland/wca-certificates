import {TestBed} from '@angular/core/testing';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {provideHttpClient, withInterceptors} from '@angular/common/http';
import {ApiService, WCA_API} from './api';
import {AuthService} from './auth';
import {wcaAuthInterceptor} from './wca-auth.interceptor';
import {CompetitionSources} from './results';
import {Competition, WCIF} from './types';
import {makeCompetitionInfo, makeEvent, makeLiveRound, makePostedRound, makeWcif} from '../testing/fixtures';
import type {V1CompetitionInfo} from '../wca-api';

const LISTS = 'https://raw.githubusercontent.com/speedcubing-ireland/wca-analysis/api/competitions';
const WCIF_URL = `${WCA_API}/v0/competitions/TestComp2024/wcif/version/2`;

describe('ApiService', () => {
  let service: ApiService;
  let httpMock: HttpTestingController;
  let token: string | null;
  let logout: jasmine.Spy;

  beforeEach(() => {
    token = 'test-token';
    logout = jasmine.createSpy('logout');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([wcaAuthInterceptor])),
        provideHttpClientTesting(),
        {provide: AuthService, useValue: {getValidAccessToken: () => token, logout}},
      ],
    });
    service = TestBed.inject(ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('getIrishCompetitions', () => {
    const day = (offset: number) => new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const competition = (id: string, city: string, offset = 0): Competition =>
      ({id, name: id, city, country: '', date: {from: day(offset), till: day(offset)}});

    function load(irish: unknown, uk: unknown): Promise<string[]> {
      const ids = new Promise<string[]>(resolve =>
        service.getIrishCompetitions().subscribe(competitions => resolve(competitions.map(({id}) => id))));
      for (const [country, body] of [['IE', irish], ['GB', uk]]) {
        const request = httpMock.expectOne(`${LISTS}/${country}.json`);
        if (body === null) {
          request.flush('', {status: 500, statusText: 'Server Error'});
        } else {
          request.flush(body);
        }
      }
      return ids;
    }

    it('should combine Irish and Northern Irish competitions', async () => {
      const ids = await load(
        {items: [competition('Dublin', 'Dublin')]},
        {items: [competition('Belfast', 'Belfast, County Antrim'), competition('London', 'London')]}
      );
      expect(ids).toEqual(['Dublin', 'Belfast']);
    });

    it('should leave out competitions far from today', async () => {
      const ids = await load({items: [competition('Old', '', -800), competition('Now', ''), competition('Far', '', 800)]}, {items: []});
      expect(ids).toEqual(['Now']);
    });

    it('should treat a list that fails to load as empty', async () => {
      expect(await load(null, {})).toEqual([]);
    });
  });

  describe('authentication', () => {
    it('should authenticate WCA requests', () => {
      service.getWcif('TestComp2024').subscribe();
      const request = httpMock.expectOne(WCIF_URL);
      expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
      request.flush(makeWcif());
    });

    it('should send requests without a token when logged out', () => {
      token = null;
      service.getWcif('TestComp2024').subscribe();
      const request = httpMock.expectOne(WCIF_URL);
      expect(request.request.headers.has('Authorization')).toBeFalse();
      request.flush(makeWcif());
    });

    it('should log out when the WCA rejects the token', () => {
      service.getWcif('TestComp2024').subscribe({error: () => undefined});
      httpMock.expectOne(WCIF_URL)
        .flush('', {status: 401, statusText: 'Unauthorized'});
      expect(logout).toHaveBeenCalled();
    });
  });

  describe('loadCompetition', () => {
    const competitionUrl = `${WCA_API}/v1/competitions/TestComp2024`;
    const wcif: WCIF = {
      ...makeWcif([
        makeEvent('333', [{id: '333-r1'}, {id: '333-r2'}]),
        makeEvent('222', [
          {id: '222-r1', linkedRounds: ['222-r1', '222-r2']},
          {id: '222-r2', linkedRounds: ['222-r1', '222-r2']},
        ]),
      ]),
      id: 'TestComp2024',
      persons: [{
        name: 'Maybe New',
        registrantId: 1,
        wcaId: '2024MAYB01',
        countryIso2: 'IE',
        roles: [],
        registration: {status: 'accepted', eventIds: ['333']},
      }] as WCIF['persons'],
    };

    let sources: CompetitionSources | undefined;

    function load(competition: V1CompetitionInfo | 'error', responses: Record<string, unknown> = {}): void {
      sources = undefined;
      service.loadCompetition('TestComp2024').subscribe(loaded => sources = loaded);
      httpMock.expectOne(WCIF_URL).flush(wcif);
      const info = httpMock.expectOne(competitionUrl);
      if (competition === 'error') {
        info.flush('', {status: 500, statusText: 'Server Error'});
      } else {
        info.flush(competition);
      }
      for (const request of httpMock.match(() => true)) {
        const path = request.request.url.slice(WCA_API.length);
        if (path in responses) {
          request.flush(responses[path]);
        } else {
          request.flush('', {status: 404, statusText: 'Not Found'});
        }
      }
    }

    const personCompetitions = {'/v0/persons/2024MAYB01/competitions': [{id: 'TestComp2024'}]};

    it('should only load posted results once they are posted', () => {
      load(makeCompetitionInfo('results_posted'), {
        '/v1/competitions/TestComp2024/results': [makePostedRound('333-r2', [])],
        ...personCompetitions,
      });

      expect(sources?.postedRounds.map(round => round.wcif_id)).toEqual(['333-r2']);
      expect(sources?.liveRounds).toEqual([]);
      expect(sources?.assignedNewcomerWcaIds).toEqual(['2024MAYB01']);
    });

    it('should load the live results of the award rounds while the competition is running', () => {
      const liveRounds = Object.fromEntries(['333-r2', '222-r1', '222-r2', '333-r1'].map(id =>
        [`/v1/competitions/TestComp2024/live/rounds/${id}`, makeLiveRound(id, [])]));
      load(makeCompetitionInfo('announced'), liveRounds);

      expect(sources?.liveRounds.map(round => round.id)).toEqual(['333-r2', '222-r1', '222-r2', '333-r1']);
      expect(sources?.postedRounds).toEqual([]);
      expect(sources?.assignedNewcomerWcaIds).toEqual([]);
    });

    it('should skip live rounds that are missing', () => {
      load(makeCompetitionInfo('announced'), {
        '/v1/competitions/TestComp2024/live/rounds/333-r1': makeLiveRound('333-r1', []),
      });
      expect(sources?.liveRounds.map(round => round.id)).toEqual(['333-r1']);
    });

    it('should load live results and check newcomer WCA IDs when the status is unknown', () => {
      spyOn(console, 'error');
      load('error', personCompetitions);

      expect(sources?.competition).toBeNull();
      expect(sources?.postedRounds).toEqual([]);
      expect(sources?.assignedNewcomerWcaIds).toEqual(['2024MAYB01']);
      expect(console.error).toHaveBeenCalled();
    });

    it('should not count WCA IDs of people who competed elsewhere', () => {
      load(makeCompetitionInfo('results_pending'), {
        '/v0/persons/2024MAYB01/competitions': [{id: 'Earlier2024'}, {id: 'TestComp2024'}],
      });
      expect(sources?.assignedNewcomerWcaIds).toEqual([]);
    });

    it('should not know the newcomers when a WCA ID could not be checked', () => {
      load(makeCompetitionInfo('results_pending'));
      expect(sources?.assignedNewcomerWcaIds).toBeNull();
    });
  });
});
