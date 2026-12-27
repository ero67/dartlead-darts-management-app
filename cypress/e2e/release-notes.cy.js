// The "What's new" popup. e2e.js marks the news as seen for every other spec;
// here showNews leaves it unseen.
describe("What's new", () => {
  before(() => Cypress.env('showNews', true))
  after(() => Cypress.env('showNews', false))

  const newsDialog = () => cy.get('[role="dialog"]').contains("What's new")

  // Stubbed sign-in: an old player account (the popup skips notes from before
  // the account existed), so the spec needs no real login and writes nothing.
  const signIn = () => {
    const user = {
      id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated',
      email: 'news@example.com', created_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: { name: 'News Tester' },
    }
    cy.intercept('**/rest/v1/**', { body: [] })
    cy.intercept('POST', '**/auth/v1/token*', {
      body: {
        access_token: 'stub', refresh_token: 'stub', token_type: 'bearer', expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600, user,
      },
    })
    cy.login('news@example.com', 'stub-password')
    cy.url().should('include', '/dashboard')
    cy.contains('h1', /./).should('be.visible')
  }

  it('stays out of the way of every other spec', () => {
    Cypress.env('showNews', false)
    signIn()
    cy.get('[role="dialog"]').should('not.exist')
    cy.then(() => Cypress.env('showNews', true))
  })

  describe('signed in', () => {
    beforeEach(signIn)

    it('pops up once', () => {
      newsDialog().should('be.visible')
      cy.contains('button', 'Got it').click()
      cy.get('[role="dialog"]').should('not.exist')
      cy.reload()
      cy.contains('h1', /./).should('be.visible')
      cy.get('[role="dialog"]').should('not.exist')
    })

    it('"All news" opens the page and one Back returns to the dashboard', () => {
      newsDialog().should('be.visible')
      cy.contains('button', 'All news').click()
      cy.url().should('include', '/news')
      cy.get('[role="dialog"]').should('not.exist')
      cy.go('back')
      cy.url().should('include', '/dashboard')
      cy.get('[role="dialog"]').should('not.exist')
    })

    it('Back closes the popup and stays on the dashboard', () => {
      newsDialog().should('be.visible')
      cy.go('back')
      cy.get('[role="dialog"]').should('not.exist')
      cy.url().should('include', '/dashboard')
    })
  })

  it('visitors can open the page but get no popup', () => {
    cy.visit('/news')
    cy.contains('h1', "What's new").should('be.visible')
    cy.contains('For everyone')
    cy.contains('For managers')
    cy.visit('/dashboard')
    cy.contains('h1', /./).should('be.visible')
    cy.get('[role="dialog"]').should('not.exist')
  })
})
