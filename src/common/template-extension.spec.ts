import {TestBed} from '@angular/core/testing';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {provideHttpClient} from '@angular/common/http';
import {CURRENT_TEMPLATE_VERSION, PodiumTemplateExtensionData, TemplateExtensionService} from './template-extension';
import {DEFAULT_CERTIFICATE_JSON, PrintService} from './print';
import {WCIF, WcifExtension} from './types';
import {WCA_API} from './api';
import {makeWcif} from '../testing/fixtures';

const EXTENSION_ID = 'io.github.speedcubing_ireland.podiumTemplate';
const SAVED_LAYOUT = '["certificate.name"]';

function makeTemplateData(overrides: Partial<PodiumTemplateExtensionData> = {}): PodiumTemplateExtensionData {
  return {
    templateVersion: CURRENT_TEMPLATE_VERSION,
    podiumCertificateJson: SAVED_LAYOUT,
    podiumCertificateStyleJson: '{"font": "mono"}',
    pageOrientation: 'portrait',
    backgroundForPreviewOnly: false,
    countries: 'IE',
    xOffset: 15,
    yOffset: 20,
    ...overrides,
  };
}

function makeExtension(data: unknown = makeTemplateData()): WcifExtension {
  return {id: EXTENSION_ID, specUrl: 'https://github.com/speedcubing-ireland/wca-certificates', data};
}

function wcifWith(...extensions: WcifExtension[]): WCIF {
  return {...makeWcif(), extensions};
}

describe('TemplateExtensionService', () => {
  let service: TemplateExtensionService;
  let httpMock: HttpTestingController;
  let printService: Partial<PrintService>;

  beforeEach(() => {
    printService = {
      podiumCertificateJson: '[]',
      podiumCertificateStyleJson: '{}',
      pageOrientation: 'landscape',
      backgroundForPreviewOnly: true,
      countries: '',
      xOffset: 0,
      yOffset: 0,
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {provide: PrintService, useValue: printService},
      ],
    });
    service = TestBed.inject(TemplateExtensionService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('loadTemplate', () => {
    it('should apply a saved template', () => {
      expect(service.loadTemplate(wcifWith(makeExtension()))).toBe('loaded');
      expect(printService).toEqual({
        podiumCertificateJson: SAVED_LAYOUT,
        podiumCertificateStyleJson: '{"font": "mono"}',
        pageOrientation: 'portrait',
        backgroundForPreviewOnly: false,
        countries: 'IE',
        xOffset: 15,
        yOffset: 20,
      });
    });

    it('should reset the layout of templates from before the current version', () => {
      for (const templateVersion of [undefined, CURRENT_TEMPLATE_VERSION - 1]) {
        printService.podiumCertificateJson = '[]';
        const result = service.loadTemplate(wcifWith(makeExtension(makeTemplateData({templateVersion, countries: 'GB'}))));

        expect(result).toBe('migrated');
        expect(printService.podiumCertificateJson).toBe(DEFAULT_CERTIFICATE_JSON);
        expect(printService.countries).toBe('GB');
      }
    });

    it('should default the vertical offset of templates saved without one', () => {
      service.loadTemplate(wcifWith(makeExtension(makeTemplateData({yOffset: undefined}))));
      expect(printService.yOffset).toBe(0);
    });

    it('should leave the print settings alone when nothing is saved', () => {
      printService.countries = 'original';
      expect(service.loadTemplate(wcifWith({id: 'other.extension', specUrl: '', data: {}}))).toBeNull();
      expect(printService.countries).toBe('original');
    });
  });

  describe('saveTemplate', () => {
    function save(wcif: WCIF): {extensions: WcifExtension[]} {
      service.saveTemplate('TestComp2024', wcif).subscribe();
      const request = httpMock.expectOne(`${WCA_API}/v0/competitions/TestComp2024/wcif`);
      expect(request.request.method).toBe('PATCH');
      request.flush({});
      return request.request.body;
    }

    it('should save the current print settings as the template', () => {
      Object.assign(printService, makeTemplateData({xOffset: 99}));
      expect(save(wcifWith())).toEqual({extensions: [makeExtension(makeTemplateData({xOffset: 99}))]});
    });

    it('should replace a saved template and keep other extensions', () => {
      const other = {id: 'other.extension', specUrl: '', data: {}};
      const body = save(wcifWith(other, makeExtension(makeTemplateData({xOffset: 1}))));
      expect(body.extensions.map(extension => extension.id)).toEqual(['other.extension', EXTENSION_ID]);
    });

    it('should load what it saves', () => {
      Object.assign(printService, makeTemplateData());
      const saved = save(wcifWith());
      Object.assign(printService, {countries: '', xOffset: 0});

      expect(service.loadTemplate(wcifWith(...saved.extensions))).toBe('loaded');
      expect(printService.countries).toBe('IE');
      expect(printService.xOffset).toBe(15);
    });
  });
});
