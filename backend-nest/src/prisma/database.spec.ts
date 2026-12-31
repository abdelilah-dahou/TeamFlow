import { databaseConfig } from './database.js';

const CA = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----';
const online = 'postgresql://app:x@db.example.com:6543/postgres';

it('refuses an online database without its certificate', () => {
  expect(() => databaseConfig({ DATABASE_URL: online })).toThrow('DATABASE_CA_CERT');
  expect(() => databaseConfig({ DATABASE_URL: online, DATABASE_CA_CERT: 'nonsense' })).toThrow('DATABASE_CA_CERT');
  // On Vercel nothing is local, whatever the address says.
  expect(() => databaseConfig({ DATABASE_URL: 'postgresql://a:b@localhost/x', VERCEL: '1' })).toThrow('DATABASE_CA_CERT');
  expect(() => databaseConfig({ DATABASE_URL: 'postgresql://a:b@10.0.0.4/x' })).toThrow('DATABASE_CA_CERT');
});

it('checks the certificate, also when its line breaks were escaped', () => {
  const config = databaseConfig({ DATABASE_URL: online, DATABASE_CA_CERT: CA.replace(/\n/g, '\\n'), VERCEL: '1' });
  expect(config.ssl).toEqual({ ca: CA, rejectUnauthorized: true });
  expect(config.max).toBe(1);
});

it('refuses address options that would switch the check off', () => {
  expect(() => databaseConfig({ DATABASE_URL: `${online}?sslmode=no-verify`, DATABASE_CA_CERT: CA })).toThrow('ssl');
});

it('connects to local databases without a certificate', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]', 'db']) {
    expect(databaseConfig({ DATABASE_URL: `postgresql://a:b@${host}:5432/x` }).ssl).toBeUndefined();
  }
  expect(() => databaseConfig({})).toThrow('DATABASE_URL');
});
