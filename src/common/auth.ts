import {Injectable, signal, computed, OnDestroy, NgZone, inject} from '@angular/core';
import {environment} from '../environments/environment';

const TOKEN_KEY = 'wca_access_token';
const TOKEN_EXPIRES_AT_KEY = 'wca_access_token_expires_at';

function parseExpiry(raw: string | null): number | null {
  const expiresAt = Number(raw);
  return raw && Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt : null;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService implements OnDestroy {
  private ngZone = inject(NgZone);
  private accessToken = signal<string | null>(null);
  isLoggedIn = computed(() => this.accessToken() !== null);
  private expiresAt: number | null = null;

  private storageListener = (event: StorageEvent) => {
    if (event.key === null || event.key === TOKEN_KEY || event.key === TOKEN_EXPIRES_AT_KEY) {
      this.ngZone.run(() => this.syncFromStorage());
    }
  };
  private popupPoll?: ReturnType<typeof setInterval>;
  private expiryTimeout?: ReturnType<typeof setTimeout>;

  constructor() {
    window.addEventListener('storage', this.storageListener);
    this.syncFromStorage();
  }

  ngOnDestroy(): void {
    window.removeEventListener('storage', this.storageListener);
    clearInterval(this.popupPoll);
    clearTimeout(this.expiryTimeout);
  }

  login(): void {
    const params = new URLSearchParams({
      client_id: environment.wcaAppId,
      redirect_uri: `${environment.appUrl}callback.html`,
      response_type: 'token',
      scope: 'manage_competitions',
    });
    const popup = window.open(`${environment.wcaUrl}/oauth/authorize?${params}`, 'wca_login', 'width=600,height=700');
    if (!popup) return;

    clearInterval(this.popupPoll);
    this.popupPoll = setInterval(() => {
      if (popup.closed) {
        clearInterval(this.popupPoll);
        this.ngZone.run(() => this.syncFromStorage());
      }
    }, 500);
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_EXPIRES_AT_KEY);
    this.syncFromStorage();
  }

  // The expiry timer may not have fired yet: browsers throttle timers in background tabs.
  getValidAccessToken(): string | null {
    if (this.isExpired()) this.logout();
    return this.accessToken();
  }

  private isExpired(): boolean {
    return this.expiresAt !== null && Date.now() >= this.expiresAt;
  }

  private syncFromStorage(): void {
    const token = localStorage.getItem(TOKEN_KEY);
    this.expiresAt = token ? parseExpiry(localStorage.getItem(TOKEN_EXPIRES_AT_KEY)) : null;
    if (this.isExpired()) {
      this.logout();
      return;
    }

    this.accessToken.set(token);
    clearTimeout(this.expiryTimeout);
    if (this.expiresAt !== null) {
      this.expiryTimeout = setTimeout(() => this.ngZone.run(() => this.logout()), this.expiresAt - Date.now());
    }
  }
}
