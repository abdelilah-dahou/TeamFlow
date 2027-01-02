import { mentionsDeployment, ordersClosing, ordersStagingDeployment } from './orders.js';

describe('an order to deploy to staging', () => {
  it.each([
    'deploy to staging',
    '@devops deploy to staging',
    '@devops, please deploy the latest version to staging now!',
    'The totals are merged. @devops: deploy main to staging, thanks',
    '@devops go ahead and redeploy to the staging environment.',
    '@devops start a staging deployment',
    '@backend_core and @devops deploy to staging',
    '@devops déploie en staging',
    '@devops Déployez la dernière version sur la préproduction, s’il vous plaît',
    '@devops merci de déployer l’application en préprod',
    '@devops lance le déploiement en staging',
    '@devops mets le projet en recette stp',
  ])('counts: %s', (text) => expect(ordersStagingDeployment(text)).toBe(true));

  it.each([
    // Questions
    '@devops deploy to staging?',
    '@devops can you deploy to staging',
    '@devops how do we deploy to staging',
    '@devops is it safe. Deploy to staging?',
    '@devops est-ce que tu déploies en staging',
    '@devops peux-tu déployer en staging ?',
    '@devops comment déployer en staging',
    // Negations
    '@devops do not deploy to staging',
    "@devops don't deploy to staging",
    '@devops don’t deploy to staging',
    '@devops never deploy to staging',
    '@devops deploy to staging. No, wait.',
    '@devops ne déploie pas en staging',
    '@devops ne déploie plus en préproduction',
    "@devops n'oublie rien. Déploie en staging",
    '@devops surtout pas : déployer en staging',
    '@devops annule. Déploie en staging',
    // Conditions, plans and reports
    '@devops deploy to staging tomorrow',
    '@devops if the tests pass, deploy to staging',
    '@devops once it is green.\nDeploy to staging',
    '@devops déploie en staging quand les tests passent',
    '@devops we deploy to staging every Friday',
    '@devops the deploy to staging failed',
    '@devops le déploiement en staging a échoué',
    '@devops write a page about how teams deploy to staging',
    // Quotes, code and lists
    '@devops she wrote "deploy to staging"',
    '@devops ```\ndeploy to staging\n```',
    '@devops\n> deploy to staging',
    '@devops add these steps:\n- deploy to staging',
    // Somewhere else, or not clear where or what
    '@devops deploy',
    '@devops deploy to production',
    '@devops déploie en production',
    '@devops deploy to staging and production',
    '@devops deploy this to staging',
    '@devops redeployment to staging',
    '@devops deploy to stagingold',
    '',
  ])('does not count: %s', (text) => expect(ordersStagingDeployment(text)).toBe(false));
});

describe('an order to close the ticket', () => {
  it.each([
    '@qa close the ticket',
    '@qa please close this ticket.',
    'All good. @qa approve and close this ticket, thanks',
    '@qa mark this ticket as done',
    '@qa mark it as done!',
    '@qa move the ticket to done',
    '@qa ferme le ticket',
    '@qa clôturez ce ticket svp',
    '@qa valide et ferme le ticket',
    '@qa passe le ticket en terminé',
  ])('counts: %s', (text) => expect(ordersClosing(text)).toBe(true));

  it.each([
    '@qa which type should items have?',
    '@qa should we close the ticket',
    '@qa can you close the ticket?',
    '@qa do not close the ticket',
    "@qa don't mark it as done",
    '@qa close the ticket when the tests pass',
    '@qa ne ferme pas le ticket',
    '@qa faut-il fermer le ticket ?',
    '@qa ferme le ticket après la revue',
    '@qa close the ticket #12',
    // Words the old version closed a ticket for
    '@qa validate the login page',
    '@qa validate this ticket',
    '@qa the tests pass',
    '@qa check the password field',
    '@qa what is done and what is not',
    '@qa the button is too close to the border',
    '@qa abandoned carts are disclosed',
  ])('does not count: %s', (text) => expect(ordersClosing(text)).toBe(false));
});

it('knows when a comment talks about a deployment', () => {
  expect(['Deploy it', 'déploiement', 'déployer', 'redeployed'].map(mentionsDeployment)).toEqual([true, true, true, true]);
  expect(['employ', 'fix the total'].map(mentionsDeployment)).toEqual([false, false]);
});
