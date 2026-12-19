import {
  assertIsolatedServer,
  createSlotWithMenuOnFreeDate,
  logInViaForm,
  searchAvailability,
} from '../support/hutFixtures.js';

describe('Mountain Hut - Slot Search with Integrated Menu', () => {
  beforeEach(() => {
    assertIsolatedServer();
  });

  it('finds a previously created slot with an assigned menu, verifies time and opens the menu', () => {
    const menuName = `E2E alpine lunch ${Date.now()}`;
    const menuContent = '<p>Polenta with mushrooms - EUR 18</p>';

    createSlotWithMenuOnFreeDate({
      meal: 'lunch',
      startTime: '12:00',
      endTime: '13:00',
      tables: [{ tableIdentifier: 'E2E table 4', seats: 4 }],
      menuName,
      menuContent,
    }).then(({ date }) => {
      logInViaForm('hiker@hut.test');
      searchAvailability(date, 'Lunch', 2);

      cy.contains('.eh-slot-tile', '12:00', { timeout: 10000 })
        .as('targetSlot')
        .find('.eh-slot-arrow')
        .click();

      cy.get('body').then(($body) => {
        if ($body.find('.eh-selection-summary').length === 0) {
          cy.get('@targetSlot').click();
        }
      });

      cy.get('.eh-selection-summary', { timeout: 10000 })
        .should('be.visible')
        .and('contain.text', '12:00');

      cy.get('.eh-meal-menu-arrow', { timeout: 10000 })
        .first()
        .click();

      cy.get('.staff-menu-paper', { timeout: 10000 })
        .should('be.visible')
        .and('contain.text', menuName);
    });
  });
});
