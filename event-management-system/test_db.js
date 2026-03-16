const postgres = require('postgres');
require('dotenv').config();

const sql = postgres(process.env.DATABASE_URL, {
  max_prepared: 0,
  ssl: 'require'
});

async function testQuery() {
    console.log('Testing query to "users" table...');
    try {
        const testEmail = 'kolluritarunsai189@gmail.com';
        console.log(`Testing parameterized query for email: ${testEmail}`);
        
        const users = await sql`SELECT * FROM users WHERE email = ${testEmail}`;
        console.log('Success! Found users:', users.length);
        if (users.length > 0) {
            console.log('User role:', users[0].role);
        } else {
            console.log('User not found in DB.');
        }
        
    } catch (err) {
        console.error('FAILED query:');
        console.error('Message:', err.message);
        console.error('Code:', err.code);
        console.error('Detail:', err.detail);
        console.error('Full Error Object:', JSON.stringify(err, null, 2));
    } finally {
        await sql.end();
    }
}

testQuery();
