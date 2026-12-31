import pg from 'pg';

export function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set`);
  return value;
}

/** One connection from an address in the environment, with the certificate checked if there is one. */
export async function connect(name) {
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, '\n');
  const connectionString = required(name);
  const host = new URL(connectionString).hostname;
  if (!ca && /[.]/.test(host) && host !== '127.0.0.1' && host !== 'host.docker.internal') {
    throw new Error('DATABASE_CA_CERT must be set for an online database');
  }
  const client = new pg.Client({ connectionString, ...(ca ? { ssl: { ca, rejectUnauthorized: true } } : {}) });
  await client.connect();
  return client;
}
