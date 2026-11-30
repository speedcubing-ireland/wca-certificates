import {ComponentFixture, TestBed, fakeAsync, tick} from '@angular/core/testing';
import {CertificateEditorComponent} from './certificate-editor.component';
import {PrintService} from '../../common/print';

class MockPrintService {
  pageOrientation: 'landscape' | 'portrait' = 'landscape';
  background: string | null = null;
  backgroundForPreviewOnly = true;
  xOffset = 0;
  yOffset = 0;
  podiumCertificateJson = '[]';
  podiumCertificateStyleJson = '{}';

  generatePreviewBuffer(callback: (buffer: ArrayBuffer) => void): void {
    callback(new ArrayBuffer(0));
  }
}

(window as unknown as Record<string, unknown>)['pdfjsLib'] = {
  GlobalWorkerOptions: {workerSrc: ''},
  getDocument: () => ({
    promise: Promise.resolve({
      getPage: () => Promise.resolve({
        getViewport: () => ({width: 700, height: 495}),
        render: () => ({promise: Promise.resolve()}),
      }),
    }),
  }),
};

describe('CertificateEditorComponent', () => {
  let component: CertificateEditorComponent;
  let fixture: ComponentFixture<CertificateEditorComponent>;
  let mockPrint: MockPrintService;

  beforeEach(async () => {
    mockPrint = new MockPrintService();

    await TestBed.configureTestingModule({
      imports: [CertificateEditorComponent],
      providers: [
        {provide: PrintService, useValue: mockPrint},
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CertificateEditorComponent);
    component = fixture.componentInstance;
    component.xOffset = 0;
    component.yOffset = 0;
    fixture.detectChanges();
  });

  const change = (currentValue: unknown, firstChange = false) =>
    ({currentValue, previousValue: undefined, firstChange, isFirstChange: () => firstChange});

  function drag(from: {x: number; y: number}, to: {x: number; y: number}): void {
    fixture.nativeElement.querySelector('[data-cy="preview-area"]')
      .dispatchEvent(new MouseEvent('mousedown', {clientX: from.x, clientY: from.y}));
    document.dispatchEvent(new MouseEvent('mousemove', {clientX: to.x, clientY: to.y}));
    document.dispatchEvent(new MouseEvent('mouseup'));
  }

  it('should size the preview to the page orientation', () => {
    const previewSize = (orientation: 'landscape' | 'portrait') => {
      component.orientation = orientation;
      fixture.detectChanges();
      const preview: HTMLElement = fixture.nativeElement.querySelector('[data-cy="preview-area"]');
      return [parseFloat(preview.style.width), Math.round(parseFloat(preview.style.height))];
    };

    const a4 = {short: 595, long: 842};
    expect(previewSize('landscape')).toEqual([700, Math.round(a4.short * 700 / a4.long)]);
    expect(previewSize('portrait')).toEqual([700, Math.round(a4.long * 700 / a4.short)]);
  });

  it('should move the preview by the offsets, scaled from points to pixels', () => {
    component.xOffset = 842;
    component.yOffset = -421;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-cy="preview-canvas"]').style.transform)
      .toBe('translate(700px, -350px)');
  });

  it('should emit offsets set with the sliders', () => {
    spyOn(component.xOffsetChange, 'emit');
    spyOn(component.yOffsetChange, 'emit');
    component.onXOffsetChange(50);
    component.onYOffsetChange(-30);
    expect(component.xOffsetChange.emit).toHaveBeenCalledWith(50);
    expect(component.yOffsetChange.emit).toHaveBeenCalledWith(-30);
  });

  describe('dragging', () => {
    it('should emit offsets dragged to', () => {
      component.lockX = false;
      component.lockY = false;
      spyOn(component.xOffsetChange, 'emit');
      spyOn(component.yOffsetChange, 'emit');

      drag({x: 100, y: 100}, {x: 150, y: 120});

      expect(component.xOffsetChange.emit).toHaveBeenCalled();
      expect(component.yOffsetChange.emit).toHaveBeenCalled();
      expect(component.dragging).toBeFalse();
    });

    it('should not move along locked axes', () => {
      component.lockX = true;
      component.lockY = true;
      component.xOffset = 10;
      component.yOffset = 10;

      drag({x: 100, y: 100}, {x: 200, y: 200});

      expect([component.xOffset, component.yOffset]).toEqual([10, 10]);
    });
  });

  describe('preview rendering', () => {
    let generatePreviewBuffer: jasmine.Spy;

    beforeEach(() => {
      generatePreviewBuffer = spyOn(mockPrint, 'generatePreviewBuffer').and.callThrough();
    });

    it('should re-render straight away when the orientation changes', () => {
      component.ngOnChanges({orientation: change('portrait')});
      expect(generatePreviewBuffer).toHaveBeenCalled();
    });

    it('should re-render shortly after the template or style stops changing', fakeAsync(() => {
      component.ngOnChanges({templateJson: change('["new"]')});
      component.ngOnChanges({styleJson: change('{"font":"mono"}')});
      expect(generatePreviewBuffer).not.toHaveBeenCalled();
      tick(400);
      expect(generatePreviewBuffer).toHaveBeenCalledTimes(1);
    }));

    it('should not re-render for the first inputs, offsets or background', () => {
      component.ngOnChanges({orientation: change('landscape', true)});
      component.ngOnChanges({xOffset: change(50), yOffset: change(30), backgroundImage: change('data:image/png;base64,')});
      expect(generatePreviewBuffer).not.toHaveBeenCalled();
    });
  });

  describe('JSON editor UX', () => {
    beforeEach(() => {
      component.showLayoutJsonEditor = true;
      fixture.detectChanges();
    });

    it('should emit templateJsonChange for valid JSON', () => {
      spyOn(component.templateJsonChange, 'emit');

      component.onLayoutJsonInput('["updated"]');

      expect(component.layoutJsonError).toBeNull();
      expect(component.templateJsonChange.emit).toHaveBeenCalledWith('["updated"]');
    });

    it('should keep invalid JSON local and show a validation error', () => {
      spyOn(component.templateJsonChange, 'emit');

      component.onLayoutJsonInput('{"broken":');
      fixture.detectChanges();

      expect(component.templateJsonChange.emit).not.toHaveBeenCalled();
      expect(component.layoutJsonError).toContain('Preview stays on the last valid template.');
      const errorEl: HTMLElement = fixture.nativeElement.querySelector('[data-cy="certificate-layout-json-error"]');
      expect(errorEl.textContent).toContain('Preview stays on the last valid template.');
    });

    it('should sync the local draft when the parent template changes', () => {
      component.layoutJsonDraft = '["local"]';
      component.layoutJsonError = 'Invalid JSON';

      component.templateJson = '["server"]';
      component.ngOnChanges({templateJson: change('["server"]')});

      expect(component.layoutJsonDraft).toBe('["server"]');
      expect(component.layoutJsonError).toBeNull();
    });
  });
});
