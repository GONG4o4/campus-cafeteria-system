// Runs `work(client)` inside a transaction.
//
// work must return { commit: true|false, value }. commit:false rolls back
// (used for "nothing to record" results). Anything thrown rolls back.
//
// Safety net for the rare case where PostgreSQL stops one of two competing
// transactions (deadlock 40P01 or serialization failure 40001): the whole
// transaction is simply run again, up to `attempts` times. All the work in
// here is safe to repeat because nothing is committed before the end.
// The locks are also always taken in one fixed order (see
// services/paymentConfirm.js), so this should almost never trigger.
const RETRYABLE = new Set(['40P01', '40001']);

async function runInTransaction(pool, work, attempts = 3) {
    for (let attempt = 1; ; attempt++) {
        const client = await pool.connect();

        try {
            await client.query('BEGIN');

            const result = await work(client);

            await client.query(result.commit ? 'COMMIT' : 'ROLLBACK');

            return result.value;
        } catch (error) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Rollback failed:', rollbackError.message);
            }

            if (!RETRYABLE.has(error.code) || attempt >= attempts) {
                throw error;
            }

            console.warn(`Transaction retried after ${error.code} (attempt ${attempt}).`);
        } finally {
            client.release();
        }
    }
}

module.exports = { runInTransaction };
