const postgres = require('postgres');
require('dotenv').config();

// Supabase Connection Pooler Details
const sql = postgres(process.env.DATABASE_URL, {
  max_prepared: 0,
  ssl: 'require'
});

// Test connection on startup
(async () => {
    try {
        const result = await sql`SELECT 1 as connected`;
        if (result && result.length > 0) {
            console.log('✅ Database connected successfully to Supabase Pooler');
        }
    } catch (err) {
        console.error('❌ Database connection failed:', err.message);
        if (err.message.includes('Tenant or user not found')) {
            console.error('💡 TIP: This usually means your DATABASE_URL in .env has an incorrect project ID or password.');
            console.error('   Username should look like: postgres.[PROJECT_REF]');
        }
    }
})();

module.exports = {
  sql: sql
};
