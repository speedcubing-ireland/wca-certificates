import {Component, ViewEncapsulation, inject, effect, EffectRef} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {MatTabsModule} from '@angular/material/tabs';
import {HttpErrorResponse} from '@angular/common/http';
import {finalize} from 'rxjs';
import {ApiService} from '../common/api';
import {PrintService} from '../common/print';
import {AuthService} from '../common/auth';
import {TemplateExtensionService, TemplateLoadResult} from '../common/template-extension';
import {environment} from '../environments/environment';
import {Competition, WCIF} from '../common/types';
import {Award, awardPodium, awardWarning, buildAwards} from '../common/awards';
import {CertificateEditorComponent} from './certificate-editor/certificate-editor.component';

const CUSTOMIZE_TAB = {index: 1, name: 'customize'};

export interface CompetitionGroup {
  title: string;
  className: string;
  color: string;
  competitions: Competition[];
}

export function groupCompetitions(competitions: Competition[], today = new Date()): CompetitionGroup[] {
  const day = today.toLocaleDateString('en-CA'); // YYYY-MM-DD, like the competition dates
  const byStart = (a: Competition, b: Competition) => a.date.from.localeCompare(b.date.from);
  return [
    {
      title: '● In Progress',
      className: 'competition-active',
      color: 'var(--success-color)',
      competitions: competitions.filter(({date}) => date.from <= day && day <= date.till).sort(byStart),
    },
    {
      title: '↗ Upcoming',
      className: 'competition-future',
      color: 'var(--accent-primary)',
      competitions: competitions.filter(({date}) => date.from > day).sort(byStart),
    },
    {
      title: '✓ Completed',
      className: 'competition-past',
      color: 'var(--text-muted)',
      competitions: competitions.filter(({date}) => date.till < day).sort((a, b) => b.date.till.localeCompare(a.date.till)),
    },
  ];
}

function errorMessage(error: HttpErrorResponse, fallback: string): string {
  return error.error?.error || error.message || fallback;
}

const TEMPLATE_MIGRATED_MESSAGE = 'Saved template was from an older version — layout has been reset to default.';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.css'],
    encapsulation: ViewEncapsulation.None,
    standalone: true,
    imports: [CommonModule, FormsModule, MatTabsModule, CertificateEditorComponent]
})
export class AppComponent {
  readonly version = environment.version;

  apiService = inject(ApiService);
  printService = inject(PrintService);
  authService = inject(AuthService);
  templateExtensionService = inject(TemplateExtensionService);

  competitionGroups: CompetitionGroup[] | null = null;
  competitionId = '';
  customCompetitionId = '';
  wcif: WCIF | null = null;
  awards: Award[] = [];
  selectedAwardIds = new Set<string>();
  error = '';
  loading = false;

  savingTemplate = false;
  reloadingTemplate = false;
  templateMessage: { text: string; type: 'success' | 'info' | 'error' } | null = null;
  private messageTimeout: ReturnType<typeof setTimeout> | null = null;

  selectedTabIndex = 0;
  pendingNavigation: { competitionId: string; tabIndex: number } | null = null;

  constructor() {
    this.readUrlParams();
    this.apiService.getIrishCompetitions().subscribe(competitions => {
      this.competitionGroups = groupCompetitions(competitions);
    });

    if (this.pendingNavigation) {
      const ref: EffectRef = effect(() => {
        if (this.authService.isLoggedIn()) {
          this.applyPendingNavigation();
          ref.destroy();
        }
      });
    }
  }

  get hasCompetitions(): boolean {
    return !!this.competitionGroups?.some(group => group.competitions.length);
  }

  get officialAwards(): Award[] {
    return this.awards.filter(award => award.official);
  }

  get unofficialAwards(): Award[] {
    return this.awards.filter(award => !award.official);
  }

  get selectedAwards(): Award[] {
    return this.awards.filter(award => this.selectedAwardIds.has(award.id));
  }

  get acceptedPersons(): number {
    return this.wcif?.persons.filter(person => person.registration?.status === 'accepted').length ?? 0;
  }

  readUrlParams(search = window.location.search): void {
    const params = new URLSearchParams(search);
    const competitionId = params.get('competition');
    if (competitionId) {
      this.pendingNavigation = {
        competitionId,
        tabIndex: params.get('tab') === CUSTOMIZE_TAB.name ? CUSTOMIZE_TAB.index : 0,
      };
    }
  }

  applyPendingNavigation(): void {
    if (this.pendingNavigation && !this.competitionId) {
      this.selectedTabIndex = this.pendingNavigation.tabIndex;
      this.handleCompetitionSelected(this.pendingNavigation.competitionId);
      this.pendingNavigation = null;
    }
  }

  onTabChange(index: number): void {
    this.selectedTabIndex = index;
    if (this.competitionId) {
      this.updateUrl(this.competitionId, index);
    }
  }

  updateUrl(competitionId: string, tabIndex = 0): void {
    const params = new URLSearchParams({competition: competitionId});
    if (tabIndex === CUSTOMIZE_TAB.index) {
      params.set('tab', CUSTOMIZE_TAB.name);
    }
    history.replaceState(null, '', `${window.location.pathname}?${params}`);
  }

  handleCompetitionSelected(competitionId: string): void {
    this.competitionId = competitionId;
    this.selectedAwardIds.clear();
    this.updateUrl(competitionId, this.selectedTabIndex);
    this.loadCompetition();
  }

  loadCompetition(): void {
    this.loading = true;
    this.error = '';
    this.apiService.loadCompetition(this.competitionId)
      .pipe(finalize(() => this.loading = false))
      .subscribe({
        next: sources => {
          this.wcif = sources.wcif;
          this.awards = buildAwards(sources);
          this.showTemplateLoadResult(this.templateExtensionService.loadTemplate(sources.wcif), 'Saved template applied.');
        },
        error: (error: HttpErrorResponse) => this.error = errorMessage(error, 'Failed to load competition data'),
      });
  }

  toggleAward(award: Award): void {
    if (!this.selectedAwardIds.delete(award.id)) {
      this.selectedAwardIds.add(award.id);
    }
  }

  warning(award: Award): string {
    return awardWarning(award, this.printService.countries);
  }

  shouldShowBlankCertificatesNotice(): boolean {
    return this.selectedAwards.some(award => !awardPodium(award, this.printService.countries).length);
  }

  printCertificates(preview: boolean): void {
    if (!this.wcif) return;
    this.printService.printCertificates(this.wcif, this.selectedAwards, preview);
  }

  formatCompetitionDate({date}: Competition): string {
    const format = (day: string) => new Date(day).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
    return date.from === date.till ? format(date.from) : `${format(date.from)} - ${format(date.till)}`;
  }

  clearBackground(fileInput: HTMLInputElement): void {
    this.printService.clearBackground();
    fileInput.value = '';
  }

  logout(): void {
    if (!confirm('Are you sure you want to log out?')) return;
    this.authService.logout();
    this.competitionId = '';
    this.wcif = null;
    this.awards = [];
    this.selectedAwardIds.clear();
    this.error = '';
    this.loading = false;
    this.selectedTabIndex = 0;
    history.replaceState(null, '', window.location.pathname);
  }

  private showTemplateMessage(text: string, type: 'success' | 'info' | 'error', ms = 3000): void {
    if (this.messageTimeout) clearTimeout(this.messageTimeout);
    this.templateMessage = { text, type };
    this.messageTimeout = setTimeout(() => this.templateMessage = null, ms);
  }

  private showTemplateLoadResult(result: TemplateLoadResult, loadedText: string, notFoundText?: string): void {
    if (result === 'migrated') {
      this.showTemplateMessage(TEMPLATE_MIGRATED_MESSAGE, 'info', 5000);
    } else if (result === 'loaded') {
      this.showTemplateMessage(loadedText, 'success');
    } else if (notFoundText) {
      this.showTemplateMessage(notFoundText, 'info');
    }
  }

  loadTemplateFromServer(): void {
    const wcif = this.wcif;
    if (!wcif) return;
    this.reloadingTemplate = true;
    this.templateMessage = null;
    this.apiService.getWcif(this.competitionId)
      .pipe(finalize(() => this.reloadingTemplate = false))
      .subscribe({
        next: latest => {
          wcif.extensions = latest.extensions;
          this.showTemplateLoadResult(
            this.templateExtensionService.loadTemplate(wcif),
            'Template loaded successfully.',
            'No saved template found for this competition.'
          );
        },
        error: (error: HttpErrorResponse) =>
          this.showTemplateMessage(errorMessage(error, 'Failed to load template from server.'), 'error', 5000),
      });
  }

  saveTemplate(): void {
    if (!this.wcif) return;
    if (!confirm('Save the current template to this competition on WCA?')) return;
    this.savingTemplate = true;
    this.templateMessage = null;

    this.templateExtensionService.saveTemplate(this.competitionId, this.wcif)
      .pipe(finalize(() => this.savingTemplate = false))
      .subscribe({
        next: () => this.showTemplateMessage('Template saved successfully.', 'success'),
        error: (error: HttpErrorResponse) => this.showTemplateMessage(errorMessage(error, 'Failed to save template'), 'error'),
      });
  }
}
