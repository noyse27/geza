import { query } from './db';
import { hashPassword, verifyPassword } from './security';

const dummy = hashPassword('not-a-real-password');

// Shared by the web login and the app login so both count against the same attempt limit.
export async function checkAdminLogin(
  username: string,
  password: string,
): Promise<'ok' | 'limited' | 'invalid'> {
  const attempt = (
    await query(
      `INSERT INTO login_attempts(key,attempts,expires_at) VALUES('admin',1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.expires_at<now() THEN 1 ELSE login_attempts.attempts+1 END,expires_at=CASE WHEN login_attempts.expires_at<now() THEN now()+interval '15 minutes' ELSE login_attempts.expires_at END RETURNING attempts`,
    )
  )[0];
  if (attempt.attempts > 20) return 'limited';
  const account = (await query('SELECT * FROM admin_account WHERE id=1'))[0];
  const valid = verifyPassword(password, account?.password_hash || dummy);
  if (!account || !valid || username !== account.username) return 'invalid';
  await query("DELETE FROM login_attempts WHERE key='admin'");
  return 'ok';
}
