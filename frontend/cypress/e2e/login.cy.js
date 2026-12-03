describe('Mountain Hut - Login Flow', () => {

  it('should allow a user to log in with valid credentials and redirect to the dashboard', () => {
    cy.viewport(1440, 900);
    // 1. Visit the login page
    cy.visit('/login');

    // 2. Fill in email and password using the real seed credentials
    cy.get('input[type="email"], input#email').type('hiker@hut.test');
    cy.get('input[type="password"], input#password').type('password');

    // 3. Click the submit/login button
    cy.get('button[type="submit"], button.login-submit-btn').click();

    // 4. Verify that the user is redirected away from the login page
    cy.url().should('not.include', '/login');

    // First check the authenticated desktop menu after navigation settles.
    cy.get('#edelweiss-account').should('be.visible').click();
    cy.contains('.dropdown-item', 'My Account').should('be.visible');
    cy.get('#edelweiss-account').click();

    // Now exercise the actual collapsed mobile navigation independently.
    cy.viewport(1000, 660);
    cy.get('button.eh-nav-toggle').should('be.visible').and('have.attr', 'aria-expanded', 'false').click();
    cy.get('button.eh-nav-toggle').should('have.attr', 'aria-expanded', 'true');
    cy.get('#edelweiss-navigation').should('have.class', 'show');
    cy.get('#edelweiss-account').should('be.visible').click();
    cy.contains('.dropdown-item', 'My Account').should('be.visible');
  });

});
