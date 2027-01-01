import pg from 'pg';

export function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set`);
  return value;
}

/** The certificate to check the database with. Only a database on this computer may go without. */
export function certificateFor(address) {
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, '\n');
  const host = new URL(address).hostname;
  if (!ca && /[.]/.test(host) && host !== '127.0.0.1' && host !== 'host.docker.internal') {
    throw new Error('DATABASE_CA_CERT must be set for an online database');
  }
  return ca;
}

/** One connection from an address in the environment, with the certificate checked if there is one. */
export async function connect(name) {
  const connectionString = required(name);
  const ca = certificateFor(connectionString);
  const client = new pg.Client({ connectionString, ...(ca ? { ssl: { ca, rejectUnauthorized: true } } : {}) });
  await client.connect();
  return client;
}
