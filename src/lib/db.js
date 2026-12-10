import postgres from 'postgres';

// prepare: false — обязательно для Supabase (транзакционный пулер pgbouncer)
const sql = postgres(process.env.DATABASE_URL, {
  prepare: false,
  max: 10,
});

export default sql;
