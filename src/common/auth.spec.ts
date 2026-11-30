import {TestBed} from '@angular/core/testing';
import {AuthService} from './auth';

const TOKEN_KEY = 'wca_access_token';
const TOKEN_EXPIRES_AT_KEY = 'wca_access_token_expires_at';

describe('AuthService', () => {
  let service: AuthService;

  function storeToken(token: string, expiresAt?: number): void {
    if (expiresAt !== undefined) localStorage.setItem(TOKEN_EXPIRES_AT_KEY, String(expiresAt));
    localStorage.setItem(TOKEN_KEY, token);
  }

  function createService(): void {
    service?.ngOnDestroy();
    TestBed.resetTestingModule();
    service = TestBed.inject(AuthService);
  }

  function expectLoggedOut(): void {
    expect(service.isLoggedIn()).toBeFalse();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(TOKEN_EXPIRES_AT_KEY)).toBeNull();
  }

  beforeEach(() => {
    localStorage.clear();
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date());
    createService();
  });

  afterEach(() => {
    service.ngOnDestroy();
    jasmine.clock().uninstall();
    localStorage.clear();
  });

  it('should use the stored token', () => {
    storeToken('existing-token');
    createService();

    expect(service.isLoggedIn()).toBeTrue();
    expect(service.getValidAccessToken()).toBe('existing-token');
  });

  it('should clear an expired token', () => {
    storeToken('expired-token', Date.now() - 1000);
    createService();

    expectLoggedOut();
  });

  it('should log out when the token expires', () => {
    storeToken('expiring-token', Date.now() + 1000);
    createService();

    jasmine.clock().tick(1001);

    expectLoggedOut();
  });

  it('should not hand out an expired token, even if the expiry timer has not fired', () => {
    storeToken('expiring-token', Date.now() + 1000);
    createService();

    jasmine.clock().mockDate(new Date(Date.now() + 2000));

    expect(service.getValidAccessToken()).toBeNull();
    expectLoggedOut();
  });

  it('should open the WCA OAuth popup and read the token once it closes', () => {
    const popup = {closed: false};
    const open = spyOn(window, 'open').and.returnValue(popup as Window);

    service.login();
    storeToken('new-token');
    popup.closed = true;
    jasmine.clock().tick(500);

    const url = new URL(open.calls.mostRecent().args[0] as string);
    expect(url.pathname).toBe('/oauth/authorize');
    expect(url.searchParams.get('response_type')).toBe('token');
    expect(url.searchParams.get('scope')).toBe('manage_competitions');
    expect(url.searchParams.get('redirect_uri')).toMatch(/callback\.html$/);
    expect(service.getValidAccessToken()).toBe('new-token');
  });

  describe('storage events', () => {
    it('should adopt a token and its expiry stored by another tab', () => {
      storeToken('event-token', Date.now() + 1000);
      window.dispatchEvent(new StorageEvent('storage', {key: TOKEN_KEY}));
      expect(service.getValidAccessToken()).toBe('event-token');

      jasmine.clock().tick(1001);
      expectLoggedOut();
    });

    it('should log out when another tab logs out', () => {
      storeToken('existing');
      createService();

      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new StorageEvent('storage', {key: TOKEN_KEY}));

      expectLoggedOut();
    });
  });
});
