// Asks a Postgres server to talk without encryption, the way a badly set up client would.
// No password is sent: the connection is closed as soon as the server has answered.
import { connect } from 'node:net';

export const PLAIN_ACCEPTED = 'a connection without encryption is accepted: it went on to ask for the password';
const PROTOCOL_3 = 196608;
const SSL_REQUEST = Buffer.from([0, 0, 0, 8, 4, 210, 22, 47]);

function startupMessage(user, database) {
  const text = Buffer.from(`user\0${user}\0database\0${database}\0\0`);
  const head = Buffer.alloc(8);
  head.writeInt32BE(text.length + 8, 0);
  head.writeInt32BE(PROTOCOL_3, 4);
  return Buffer.concat([head, text]);
}

/** Sends one message and returns the first bytes of the answer. */
function ask(host, port, message, timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port });
    const finish = (done, value) => {
      socket.destroy();
      done(value);
    };
    socket.setTimeout(timeoutMs, () => finish(reject, new Error('no answer')));
    socket.on('connect', () => socket.write(message));
    socket.on('data', (data) => finish(resolve, data));
    socket.on('error', (error) => finish(reject, new Error(error.code ?? 'connection failed')));
    socket.on('end', () => finish(reject, new Error('closed without an answer')));
  });
}

function errorFields(answer) {
  const fields = {};
  for (const part of answer.subarray(5).toString('utf8').split('\0')) {
    if (part) fields[part[0]] = part.slice(1);
  }
  return { code: fields.C ?? '', text: fields.M ?? '' };
}

/** Null when unencrypted connections are refused and encrypted ones offered; otherwise what is wrong. */
export async function plainConnectionProblem({ host, port, user, database = 'postgres', timeoutMs = 10000 }) {
  const offer = await ask(host, port, SSL_REQUEST, timeoutMs);
  if (offer.toString('latin1', 0, 1) !== 'S') return 'encryption is not offered at all';
  const answer = await ask(host, port, startupMessage(user, database), timeoutMs);
  const kind = answer.toString('latin1', 0, 1);
  if (kind === 'R') return PLAIN_ACCEPTED;
  if (kind !== 'E') return 'the server gave an answer this check does not know';
  const { code, text } = errorFields(answer);
  // Supabase's pooler says "SSL connection is required"; Postgres itself says "no encryption" or "SSL off".
  if (code === 'ESSLREQUIRED' || /SSL connection is required|no encryption|SSL off/i.test(text)) return null;
  return `refused, but not because encryption is missing (${code}), so nothing is proven`;
}
