import { db } from './db.js';

const SESSION_TIMEOUT_MINUTES = 15;

export function isExpired(session) {
  return Date.now() - session.lastSeen > SESSION_TIMEOUT_MINUTES * 60_000;
}

export async function requireLogin(req, res, next) {
  const session = await db.sessions.find(req.cookies.sid);
  if (!session || isExpired(session)) return res.redirect('/login');
  req.user = session.user;
  next();
}
