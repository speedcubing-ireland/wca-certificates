/// <reference types="cypress" />

describe('URL bookmarking', () => {
  it('should open the competition in the URL on the podium tab', () => {
    cy.visit('/?competition=TestCompetition2024&tab=bogus');
    cy.waitForCompetitionLoad();

    cy.get('.comp-title').should('contain', 'TestCompetition2024');
    cy.get('.events-table').should('be.visible');
  });

  it('should open the tab in the URL', () => {
    cy.visit('/?competition=TestCompetition2024&tab=customize');
    cy.waitForCompetitionLoad();

    cy.contains('Certificate Layout').should('be.visible');
  });

  it('should keep the tab in the URL', () => {
    cy.visit('/?competition=TestCompetition2024');
    cy.waitForCompetitionLoad();

    cy.contains('.mat-mdc-tab', 'Customize Podium').click();
    cy.location('search').should('eq', '?competition=TestCompetition2024&tab=customize');

    cy.contains('.mat-mdc-tab', 'Podium Certificates').click();
    cy.location('search').should('eq', '?competition=TestCompetition2024');
  });
});
