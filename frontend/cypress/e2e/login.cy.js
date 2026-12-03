describe('Mountain Hut - Login Flow', () => {

  it('should allow a user to log in with valid credentials and redirect to the dashboard', () => {
    // 1. Visit the login page
    cy.visit('/login');

    // 2. Fill in email and password using the real seed credentials
    cy.get('input[type="email"], input#email').type('hiker@hut.test');
    cy.get('input[type="password"], input#password').type('password');

    // 3. Click the submit/login button
    cy.get('button[type="submit"], button.login-submit-btn').click();

    // 4. Verify that the user is redirected away from the login page
    cy.url().should('not.include', '/login');

    // Verify the authenticated account, including the collapsed responsive navbar.
    cy.get('#edelweiss-account').should('exist');
    cy.get('button.eh-nav-toggle').then(($toggle) => {
      if ($toggle.is(':visible') && $toggle.attr('aria-expanded') !== 'true') cy.wrap($toggle).click();
    });
    cy.get('#edelweiss-account').should('be.visible').click();
    cy.contains('.dropdown-item', 'My Account').should('be.visible');
  });

});
