// Invented settings, the same for both stacks. Nothing here opens anything real.
export const SECRETS = {
  stripe: 'ci-secret-parity-stripe',
  deployment: 'ci-secret-parity-deploy',
  slack: 'ci-secret-parity-slack',
  relay: 'ci-secret-parity-bot-relay-0123456789',
};
const ACCESS = 'ci-secret-parity-access-0123456789-0123456789';

/** `fakes` is the address of the fake servers as the stack sees it. */
export const shared = (fakes) => ({
  CORS_ALLOWED_ORIGINS: 'http://web.test',
  // As the Python version was: anybody may sign up, and every workspace may use the agents.
  REGISTRATION_MODE: 'open',
  AI_ACCESS_MODE: 'all',
  AGENT_EMAIL_DOMAIN: 'agents.example.test',
  GITHUB_API_URL: `${fakes}/github-api`,
  GITHUB_WEB_URL: fakes,
  OLLAMA_BASE_URL: `${fakes}/ollama`,
  OLLAMA_MODEL: 'parity',
  STRIPE_WEBHOOK_SECRET: SECRETS.stripe,
  ALLOW_MOCK_BILLING: 'true',
  DEPLOY_HOOK_URL_STAGING: `${fakes}/hook`,
  DEPLOY_HOOK_SECRET: SECRETS.deployment,
  DEPLOY_HOOK_WORKSPACE_ID: '1',
  DEPLOY_CALLBACK_BASE_URL: 'http://api.test',
  SLACK_SIGNING_SECRET: SECRETS.slack,
  BOT_RELAY_SECRET: SECRETS.relay,
  BOT_RELAY_WORKSPACE_ID: '1',
  AGENT_ALLOW_PLATFORM_GITHUB_TOKEN: 'false',
  AGENT_PROTECTED_REPOS: 'parity-owner/protected',
  AGENT_VERIFY_EXECUTOR: 'auto',
  AGENT_VERIFY_TIMEOUT: '20',
  GIT_AUTHOR_NAME: 'Parity Agents',
  GIT_AUTHOR_EMAIL: 'agents@example.invalid',
  OUTBOUND_ALLOW_PRIVATE_HOSTS: 'true',
  JWT_SECRET: ACCESS,
  JWT_REFRESH_SECRET: `${ACCESS}-refresh`,
  PYTHON_AI_JWT_SECRET: `${ACCESS}-bridge`,
  INTEGRATION_ENCRYPTION_KEY: `${ACCESS}-integrations`,
  // Never a real provider, whatever is set on this computer.
  GEMINI_API_KEY: '',
  OPENAI_API_KEY: '',
  STRIPE_SECRET_KEY: '',
  CLERK_SECRET_KEY: '',
  CLERK_PUBLISHABLE_KEY: '',
  KEYCLOAK_URL: '',
  KEYCLOAK_ISSUER_URL: '',
  GITHUB_TOKEN: '',
  GH_TOKEN: '',
});
