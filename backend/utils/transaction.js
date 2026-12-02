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
