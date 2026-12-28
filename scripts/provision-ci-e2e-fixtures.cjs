// Only GitHub's disposable loopback test database may be provisioned.
const crypto = require('node:crypto');
const fs = require('node:fs');
const { Client } = require('../backend/node_modules/pg');
const { hashPassword } = require('../backend/dist/utils/password');
async function main() {
  if (process.env.GITHUB_ACTIONS !== 'true' || !process.env.GITHUB_ENV ||
      !['127.0.0.1','localhost'].includes(process.env.PGHOST || '127.0.0.1') ||
      (process.env.PGDATABASE || 'vidyasetu_db') !== 'vidyasetu_db') {
    throw new Error('CI fixture provisioning requires the disposable GitHub Actions database');
  }
  const password = crypto.randomBytes(24).toString('base64url') + 'A1';
  console.log('::add-mask::' + password);
  const hash = await hashPassword(password);
  const client = new Client({host:'127.0.0.1',port:5432,database:'vidyasetu_db',user:'postgres',password:process.env.PGPASSWORD || 'postgres'});
  await client.connect();
  try {
    const result = await client.query(`UPDATE users SET password_hash=$1, password_changed_at=NOW(),
      password_failed_attempts=0,password_locked_until=NULL,must_change_password=FALSE
      WHERE status='ACTIVE' AND mobile ~ '^9[0-4][0-9]{8}$'`,[hash]);
    // The early-years importer smoke needs an unlinked Student identity.
    await client.query(`INSERT INTO users(mobile,name,username,role,status,language,password_hash,password_changed_at)
      VALUES('9888800023','CI Early Learner','ci.early.learner','STUDENT','ACTIVE','en',$1,NOW())
      ON CONFLICT(mobile) DO UPDATE SET password_hash=EXCLUDED.password_hash
      WHERE users.username='ci.early.learner' AND users.role='STUDENT'`,[hash]);
    if (!result.rowCount) throw new Error('No active synthetic E2E accounts found');
    fs.appendFileSync(process.env.GITHUB_ENV, 'VIDYASETU_E2E_PASSWORD=' + password + '\n');
    console.log('Provisioned disposable E2E password for ' + result.rowCount + ' synthetic accounts');
  } finally { await client.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode=1; });
