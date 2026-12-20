import {
  assertIsolatedServer,
  createSlotWithBookingsOnFreeDate,
  logInViaForm,
} from '../support/hutFixtures.js';

const dayLabel = (date) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

function pickStaffDate(trigger, date) {
  cy.get(trigger).click();
  function pick(monthsLeft = 4) {
    cy.get('.staff-calendar').then((calendar) => {
      const day = calendar.find(`button[aria-label="${dayLabel(date)}"]`);
      if (day.length) {
        cy.wrap(day).click();
      } else {
        if (!monthsLeft) throw new Error(`Date ${date} not present in staff calendar.`);
        cy.get('.staff-calendar button[aria-label="Next month"]').click();
        pick(monthsLeft - 1);
      }
    });
  }
  pick();
}

describe('Mountain Hut - Employee Overview Occupancy E2E', () => {
  beforeEach(() => {
    assertIsolatedServer();
  });

  it('shows expected booked and remaining seats on overview for a slot with existing bookings', () => {
    const tables = [
      { tableIdentifier: 'E2E occ 2', seats: 2 },
      { tableIdentifier: 'E2E free 4', seats: 4 },
    ];
    const bookedPartySize = 2;
    const totalSeats = tables.reduce((sum, t) => sum + t.seats, 0);
    const remainingSeats = totalSeats - bookedPartySize;

    createSlotWithBookingsOnFreeDate({
      meal: 'lunch',
      startTime: '12:00',
      endTime: '13:00',
      tables,
      bookings: [{ email: 'hiker@hut.test', partySize: bookedPartySize }],
    }).then(({ date }) => {
      logInViaForm('employee@hut.test');

      pickStaffDate('#staff-overview-date', date);

      cy.contains('.staff-slot-card', '12:00', { timeout: 10000 })
        .should('be.visible')
        .within(() => {
          cy.get('.occupancy-seat--booked')
            .should('have.length', 1)
            .and('contain.text', String(bookedPartySize));
          cy.get('.occupancy-seat--remaining')
            .should('have.length', 1)
            .and('contain.text', String(remainingSeats));
        });
    });
  });
});

