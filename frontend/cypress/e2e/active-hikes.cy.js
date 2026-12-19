import {
  assertIsolatedServer,
  createActiveHikesForE2E,
  logInViaForm,
} from '../support/hutFixtures.js';

describe('Mountain Hut - Staff Manage Hikes Active Hikes E2E', () => {
  beforeEach(() => {
    assertIsolatedServer();
  });

  it('shows active hikes created ahead of time in the staff manage hikes view', () => {
    const suffix = Date.now();
    const firstDestination = `E2E Rifugio Nord ${suffix}`;
    const secondDestination = `E2E Passo Est ${suffix}`;

    createActiveHikesForE2E([
      {
        hikerEmail: 'hiker@hut.test',
        destination: firstDestination,
        route: 'North ridge trail',
        passagePoints: ['Colle Alto'],
        minutesAgo: 90,
        minutesAhead: 180,
      },
      {
        hikerEmail: 'hiker@hut.test',
        destination: secondDestination,
        route: 'East valley loop',
        passagePoints: ['Ponte di Pietra'],
        minutesAgo: 45,
        minutesAhead: 240,
      },
    ]).then(() => {
      logInViaForm('employee@hut.test');

      // Adatta il selettore o la route se Manage Hikes ha un link/tab dedicato
      cy.contains('a, button', /manage hikes/i, { timeout: 10000 }).click();

      cy.contains(firstDestination, { timeout: 10000 }).should('be.visible');
      cy.contains(secondDestination, { timeout: 10000 }).should('be.visible');
    });
  });
});
