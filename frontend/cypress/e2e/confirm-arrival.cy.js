import {
  assertIsolatedServer,
  cleanupE2EHikes,
  createActiveHikesForE2E,
  logInViaForm,
} from '../support/hutFixtures.js';

describe('Mountain Hut - Hiker Confirm Arrival E2E', () => {
  beforeEach(() => {
    assertIsolatedServer();
    cleanupE2EHikes();
  });

  afterEach(() => {
    cleanupE2EHikes();
  });

  it('opens My Hikes for an active hike, confirms arrival, and shows completed state', () => {
    const hikeDestination = `E2E Rifugio Rientro ${Date.now()}`;

    createActiveHikesForE2E([
      {
        hikerEmail: 'hiker@hut.test',
        destination: hikeDestination,
        route: 'Sentiero principale dal rifugio',
        passagePoints: ['Bivio Nord'],
        minutesAgo: 90,
        minutesAhead: 60,
      },
    ]).then(() => {
      logInViaForm('hiker@hut.test');

      cy.get('header button[aria-expanded], nav button[aria-expanded], .eh-user-menu button', {
        timeout: 10000,
      })
        .first()
        .click();

      cy.contains('a, button, [role="menuitem"]', /my hikes/i, { timeout: 10000 }).click();
      cy.url({ timeout: 10000 }).should('include', '/my-hikes');

      // Apri la card corrispondente alla hike creata dal test
      cy.contains(hikeDestination, { timeout: 10000 })
        .should('be.visible')
        .parents('.eh-my-hike-card, article, li')
        .first()
        .within(() => {
          cy.get('.eh-my-hike-card-actions > .eh-manage-arrow-button').click();
        });

      cy.get('.eh-hike-arrival > .eh-button', { timeout: 10000 }).should('be.visible').click();
      cy.contains('[role="dialog"] button, .eh-modal button, button', /^confirm arrival$/i, {
        timeout: 10000,
      })
        .should('be.visible')
        .click();

      cy.contains(/safe arrival confirmed! your hike has been marked as completed\./i, {
        timeout: 10000,
      }).should('be.visible');

      cy.get('.is-selected > .eh-manage-card-text > strong', { timeout: 10000 })
        .should('be.visible')
        .and('contain.text', hikeDestination);

      cy.get('.is-selected', { timeout: 10000 }).should('contain.text', 'Actual return:');
    });
  });
});
