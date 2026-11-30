import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';
import {WCA_API} from './api';
import {DEFAULT_CERTIFICATE_JSON, PrintService} from './print';
import {WCIF, WcifExtension} from './types';

const EXTENSION_ID = 'io.github.speedcubing_ireland.podiumTemplate';
const SPEC_URL = 'https://github.com/speedcubing-ireland/wca-certificates';

export const CURRENT_TEMPLATE_VERSION = 2;

export interface PodiumTemplateExtensionData {
  templateVersion?: number;
  podiumCertificateJson: string;
  podiumCertificateStyleJson: string;
  pageOrientation: 'landscape' | 'portrait';
  backgroundForPreviewOnly: boolean;
  countries: string;
  xOffset: number;
  yOffset?: number;
}

export type TemplateLoadResult = 'loaded' | 'migrated' | null;

@Injectable({
  providedIn: 'root'
})
export class TemplateExtensionService {
  private httpClient = inject(HttpClient);
  private printService = inject(PrintService);

  loadTemplate(wcif: WCIF): TemplateLoadResult {
    const data = wcif.extensions.find(extension => extension.id === EXTENSION_ID)?.data as
      PodiumTemplateExtensionData | undefined;
    if (!data) return null;

    const migrated = (data.templateVersion ?? 0) < CURRENT_TEMPLATE_VERSION;
    Object.assign(this.printService, {
      podiumCertificateJson: migrated ? DEFAULT_CERTIFICATE_JSON : data.podiumCertificateJson,
      podiumCertificateStyleJson: data.podiumCertificateStyleJson,
      pageOrientation: data.pageOrientation,
      backgroundForPreviewOnly: data.backgroundForPreviewOnly,
      countries: data.countries,
      xOffset: data.xOffset,
      yOffset: data.yOffset ?? 0,
    });
    return migrated ? 'migrated' : 'loaded';
  }

  saveTemplate(competitionId: string, wcif: WCIF): Observable<unknown> {
    const data: PodiumTemplateExtensionData = {
      templateVersion: CURRENT_TEMPLATE_VERSION,
      podiumCertificateJson: this.printService.podiumCertificateJson,
      podiumCertificateStyleJson: this.printService.podiumCertificateStyleJson,
      pageOrientation: this.printService.pageOrientation,
      backgroundForPreviewOnly: this.printService.backgroundForPreviewOnly,
      countries: this.printService.countries,
      xOffset: this.printService.xOffset,
      yOffset: this.printService.yOffset,
    };
    const extension: WcifExtension = {id: EXTENSION_ID, specUrl: SPEC_URL, data};
    return this.httpClient.patch(`${WCA_API}/v0/competitions/${competitionId}/wcif`, {
      extensions: [...wcif.extensions.filter(other => other.id !== EXTENSION_ID), extension],
    });
  }
}
