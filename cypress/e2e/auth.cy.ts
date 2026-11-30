/// <reference types="cypress" />

function logInFromAnotherWindow(): void {
  cy.window().then(win => {
    win.localStorage.setItem('wca_access_token', 'fake-token');
    win.dispatchEvent(new StorageEvent('storage', { key: 'wca_access_token' }));
  });
}

describe('Authentication', () => {
  it('should ask to log in instead of listing competitions', () => {
    window.localStorage.removeItem('wca_access_token');
    cy.visit('/');

    cy.contains('Please log in with your WCA account to access competitions').should('be.visible');
    cy.get('.competition').should('not.exist');
  });

  it('should open a bookmarked competition and tab once logged in', () => {
    window.localStorage.removeItem('wca_access_token');
    cy.visit('/?competition=TestCompetition2024&tab=customize');
    cy.contains('Please log in with your WCA account').should('be.visible');

    logInFromAnotherWindow();

    cy.waitForCompetitionLoad();
    cy.get('.comp-title').should('contain', 'TestCompetition2024');
    cy.contains('Certificate Layout').should('be.visible');
  });

  it('should close the competition and forget the token on logout', () => {
    cy.visit('/?competition=TestCompetition2024');
    cy.waitForCompetitionLoad();
    cy.on('window:confirm', () => true);

    cy.contains('button', 'Log Out (WCA)').click();

    cy.contains('Please log in with your WCA account to access competitions').should('be.visible');
    cy.get('.comp-interface').should('not.exist');
    cy.location('search').should('eq', '');
    cy.window().its('localStorage').invoke('getItem', 'wca_access_token').should('be.null');
  });

  it('should stay logged in when logout is not confirmed', () => {
    cy.visit('/');
    cy.on('window:confirm', () => false);

    cy.contains('button', 'Log Out (WCA)').click();

    cy.contains('button', 'Log Out (WCA)').should('be.visible');
    cy.window().its('localStorage').invoke('getItem', 'wca_access_token').should('eq', 'fake-token');
  });

  it('should store the token from the OAuth callback', () => {
    cy.visit('/callback.html#access_token=test-token-123&token_type=Bearer');
    cy.window().its('localStorage').invoke('getItem', 'wca_access_token').should('eq', 'test-token-123');
  });
});
