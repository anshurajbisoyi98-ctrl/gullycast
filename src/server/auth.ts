import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { jwtVerify, SignJWT } from 'jose';
import { config } from './config.ts';
import { query, setting, uniqueViolation } from './db.ts';

export interface User { id: number; email: string; name: string; role: 'fan' | 'admin' }
export const DEMO_ADMIN = 'demo-admin@gullycast.demo';
const argon = { memoryCost: 19456, timeCost: 2, parallelism: 1 }; // OWASP minimum for argon2id, the library default
let secret: Uint8Array;
let decoy: string;

export async function initAuth() {
  const value = config.jwtSecret || (await setting('jwt_secret', () => randomBytes(32).toString('hex')));
  secret = new TextEncoder().encode(value);
  decoy = await hash(randomBytes(16), argon);
  // The login printed in the README, for people trying the app. Only ever a fan.
  await query(`insert into users (email, name, password_hash) values ('fan@gullycast.demo', 'Demo fan', $1) on conflict (email) do nothing`, [await hash('cover-drive', argon)]);
  if (config.demoAdmin) {
    await query(`insert into users (email, name, password_hash, role) values ($1, 'Demo admin', $2, 'admin') on conflict (email) do nothing`, [DEMO_ADMIN, await hash('third-umpire', argon)]);
  }
  if (config.adminEmail && config.adminPassword) {
    await query(
      `insert into users (email, name, password_hash, role) values ($1, 'Match admin', $2, 'admin')
       on conflict (email) do update set role = 'admin', password_hash = excluded.password_hash`,
      [config.adminEmail, await hash(config.adminPassword, argon)]);
  }
}

const issue = async (user: User) => ({
  token: await new SignJWT({ name: user.name }).setProtectedHeader({ alg: 'HS256' }).setSubject(String(user.id)).setIssuedAt().setExpirationTime('7d').sign(secret),
  user,
});

/** Marks text as ours, so the voice only reads out answers this server wrote. */
export const seal = (text: string) => createHmac('sha256', secret).update(`speak:${text}`).digest('hex');
export const sealed = (text: string, mark: string) => { const a = Buffer.from(seal(text)), b = Buffer.from(mark); return a.length === b.length && timingSafeEqual(a, b); };

/** Always creates a fan. Null if the email is taken. */
export async function signup(email: string, password: string, name: string) {
  try {
    const [user] = await query<User>('insert into users (email, name, password_hash) values ($1,$2,$3) returning id, email, name, role',
      [email, name, await hash(password, argon)]);
    return issue(user);
  } catch (e) {
    if (uniqueViolation(e)) return null;
    throw e;
  }
}

export async function login(email: string, password: string) {
  const [row] = await query<User & { password_hash: string }>('select id, email, name, role, password_hash from users where email = $1', [email]);
  // Verify against a decoy when there is no such user, so timing does not reveal who has an account.
  const ok = await verify(row?.password_hash ?? decoy, password);
  if (!row || !ok) return null;
  return issue({ id: row.id, email: row.email, name: row.name, role: row.role });
}

/** The role comes from the database, not the token, so removing an admin takes effect at once. */
export async function userFromHeader(header: string | undefined): Promise<User | null> {
  const token = header?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    return (await query<User>('select id, email, name, role from users where id = $1', [Number(payload.sub)]))[0] ?? null;
  } catch (e) {
    if ((e as { code?: string }).code?.startsWith('ERR_J')) return null;
    throw e;
  }
}
