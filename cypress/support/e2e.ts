import './commands';

beforeEach(() => {
  window.localStorage.setItem('wca_access_token', 'fake-token');

  cy.intercept('GET', '**/wca-analysis/api/competitions/IE.json', { fixture: 'competitions.json' }).as('getIrishCompetitions');
  cy.intercept('GET', '**/wca-analysis/api/competitions/GB.json', { fixture: 'competitions-gb.json' }).as('getUKCompetitions');
  cy.intercept('GET', '**/api/v0/competitions/*/wcif/version/2', { fixture: 'wcif.json' }).as('getWcif');
  cy.intercept('GET', '**/api/v1/competitions/*', { body: {id: 'TestCompetition2024', status: 'results_posted'} });
  cy.intercept('GET', '**/api/v1/competitions/*/results', { fixture: 'posted-results.json' });
  cy.intercept('GET', '**/api/v1/competitions/*/live/rounds/*', { body: {competitors: [], results: [], completed_competitors: 0} });
});
