const oracledb = require('oracledb');
const loadEnvFile = require('./utils/envUtil');

const envVariables = loadEnvFile('./.env');

// Database configuration setup. Ensure your .env file has the required database credentials.
const dbConfig = {
    user: envVariables.ORACLE_USER,
    password: envVariables.ORACLE_PASS,
    connectString: `${envVariables.ORACLE_HOST}:${envVariables.ORACLE_PORT}/${envVariables.ORACLE_DBNAME}`,
    poolMin: 1,
    poolMax: 3,
    poolIncrement: 1,
    poolTimeout: 60
};

// initialize connection pool
async function initializeConnectionPool() {
    try {
        await oracledb.createPool(dbConfig);
        console.log('Connection pool started');
    } catch (err) {
        console.error('Initialization error: ' + err.message);
    }
}

async function closePoolAndExit() {
    console.log('\nTerminating');
    try {
        await oracledb.getPool().close(10); // 10 seconds grace period for connections to finish
        console.log('Pool closed');
        process.exit(0);
    } catch (err) {
        console.error(err.message);
        process.exit(1);
    }
}

initializeConnectionPool();

process
    .once('SIGTERM', closePoolAndExit)
    .once('SIGINT', closePoolAndExit);


// ----------------------------------------------------------
// Wrapper to manage OracleDB actions, simplifying connection handling.
async function withOracleDB(action) {
    let connection;
    try {
        connection = await oracledb.getConnection(); // Gets a connection from the default pool 
        return await action(connection);
    } catch (err) {
        console.error(err);
        throw err;
    } finally {
        if (connection) {
            try {
                await connection.close();
            } catch (err) {
                console.error(err);
            }
        }
    }
}


// ----------------------------------------------------------
// Core functions for database operations
// Modify these functions, especially the SQL queries, based on your project's requirements and design.
async function testOracleConnection() {
    return await withOracleDB(async (connection) => {
        return true;
    }).catch(() => {
        return false;
    });
}

// Fetch inventory owned by the application user through their storage locations.
async function fetchInventoryFromDb(email) {
    if (typeof email !== 'string' || email.trim() === '') {
        throw new Error('An application user email is required to fetch inventory.');
    }

    return await withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT b.batchID AS "batchID",
                    i.ingredientName AS "ingredientName",
                    b.remainingQuantity AS "remainingQuantity",
                    i.baseUnit AS "baseUnit",
                    s.locationName AS "locationName",
                    TO_CHAR(b.bestBeforeDate, 'YYYY-MM-DD') AS "bestBeforeDate"
             FROM IngredientBatch b
             JOIN Ingredient i ON i.ingredientName = b.ingredientName
             JOIN StorageLocation s ON s.storageID = b.storageID
             WHERE s.email = :email
             ORDER BY b.bestBeforeDate NULLS LAST, b.batchID`,
            { email: email.trim() },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

function batchInputError(message) {
    const error = new Error(message);
    error.status = 400;
    return error;
}

async function fetchIngredients() {
    return getRows(`SELECT ingredientName AS "ingredientName", category AS "category",
                          baseUnit AS "baseUnit" FROM Ingredient ORDER BY ingredientName`);
}

async function fetchStorageLocations(email) {
    return getRows(`SELECT storageID AS "storageID", locationName AS "locationName",
                          description AS "description" FROM StorageLocation
                   WHERE email = :email ORDER BY locationName, storageID`, { email });
}

async function insertIngredientBatch(email, input = {}) {
    const { batchID, storageID, quantityAdded, ingredientName, bestBeforeDate = null } = input || {};
    if (!Number.isSafeInteger(batchID) || batchID <= 0 ||
        !Number.isSafeInteger(storageID) || storageID <= 0) {
        throw batchInputError('Batch ID and storage ID must be positive whole numbers.');
    }
    if (typeof quantityAdded !== 'number' || !Number.isFinite(quantityAdded) ||
        quantityAdded <= 0 || quantityAdded > 999999999.999 ||
        Math.abs(quantityAdded * 1000 - Math.round(quantityAdded * 1000)) > 0.0001) {
        throw batchInputError('Enter a positive quantity up to 999999999.999, with at most three decimal places.');
    }
    if (typeof ingredientName !== 'string' || !ingredientName.trim() || ingredientName.length > 100) {
        throw batchInputError('Please choose an ingredient.');
    }
    // Oracle checks whether this date exists (for example, rejecting February 30).
    if (bestBeforeDate !== null && bestBeforeDate !== '' &&
        (typeof bestBeforeDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(bestBeforeDate))) {
        throw batchInputError('Best-before date must use YYYY-MM-DD.');
    }

    return withOracleDB(async (connection) => {
        const storage = await connection.execute(
            'SELECT storageID FROM StorageLocation WHERE storageID = :storageID AND email = :email',
            { storageID, email });
        if (storage.rows.length === 0) {
            throw batchInputError('Choose an existing storage location belonging to the current user.');
        }
        await connection.execute(
            `INSERT INTO IngredientBatch
                (batchID, quantityAdded, bestBeforeDate, remainingQuantity, ingredientName, storageID)
             VALUES (:batchID, :quantityAdded, TO_DATE(:bestBeforeDate, 'FXYYYY-MM-DD'),
                     :quantityAdded, :ingredientName, :storageID)`,
            { batchID, quantityAdded, bestBeforeDate, ingredientName: ingredientName.trim(), storageID },
            { autoCommit: true });
        return { batchID };
    });
}

async function fetchDemotableFromDb() {
    return await withOracleDB(async (connection) => {
        const result = await connection.execute('SELECT * FROM DEMOTABLE');
        return result.rows;
    }).catch(() => {
        return [];
    });
}

async function initiateDemotable() {
    return await withOracleDB(async (connection) => {
        try {
            await connection.execute(`DROP TABLE DEMOTABLE`);
        } catch(err) {
            console.log('Table might not exist, proceeding to create...');
        }

        const result = await connection.execute(`
            CREATE TABLE DEMOTABLE (
                id NUMBER PRIMARY KEY,
                name VARCHAR2(20)
            )
        `);
        return true;
    }).catch(() => {
        return false;
    });
}

async function insertDemotable(id, name) {
    return await withOracleDB(async (connection) => {
        const result = await connection.execute(
            `INSERT INTO DEMOTABLE (id, name) VALUES (:id, :name)`,
            [id, name],
            { autoCommit: true }
        );

        return result.rowsAffected && result.rowsAffected > 0;
    }).catch(() => {
        return false;
    });
}

async function updateNameDemotable(oldName, newName) {
    return await withOracleDB(async (connection) => {
        const result = await connection.execute(
            `UPDATE DEMOTABLE SET name=:newName where name=:oldName`,
            [newName, oldName],
            { autoCommit: true }
        );

        return result.rowsAffected && result.rowsAffected > 0;
    }).catch(() => {
        return false;
    });
}

async function countDemotable() {
    return await withOracleDB(async (connection) => {
        const result = await connection.execute('SELECT Count(*) FROM DEMOTABLE');
        return result.rows[0][0];
    }).catch(() => {
        return -1;
    });
}

// ----------------------------------------------------------
// Waste & Analytics (Jefferson)

async function getRows(sql, binds = {}) {
    return await withOracleDB(async (connection) => {
        const result = await connection.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
        return result.rows;
    });
}

// Query 7: aggregation with GROUP BY
async function wasteByCategory() {
    return getRows(
        `SELECT i.category AS "category",
                i.baseUnit AS "unit",
                COUNT(*) AS "times",
                SUM(w.quantityDiscarded) AS "total"
         FROM WasteEvent w
         JOIN IngredientBatch b ON b.batchID = w.batchID
         JOIN Ingredient i ON i.ingredientName = b.ingredientName
         GROUP BY i.category, i.baseUnit
         ORDER BY SUM(w.quantityDiscarded) DESC, i.category`
    );
}

// Query 8: aggregation with HAVING
async function repeatWaste(min) {
    return getRows(
        `SELECT b.ingredientName AS "name",
                COUNT(*) AS "times",
                TO_CHAR(MAX(w.discardedDate), 'YYYY-MM-DD') AS "lastDate"
         FROM WasteEvent w
         JOIN IngredientBatch b ON b.batchID = w.batchID
         GROUP BY b.ingredientName
         HAVING COUNT(*) >= :minTimes
         ORDER BY COUNT(*) DESC, b.ingredientName`,
        { minTimes: min }
    );
}

// Query 9: nested aggregation with GROUP BY
async function commonReasons() {
    return getRows(
        `SELECT reason AS "reason",
                COUNT(*) AS "times"
         FROM WasteEvent
         WHERE reason IS NOT NULL
         GROUP BY reason
         HAVING COUNT(*) > (SELECT AVG(COUNT(*))
                            FROM WasteEvent
                            WHERE reason IS NOT NULL
                            GROUP BY reason)
         ORDER BY COUNT(*) DESC, reason`
    );
}

module.exports = {
    fetchIngredients,
    fetchStorageLocations,
    insertIngredientBatch,
    wasteByCategory,
    repeatWaste,
    commonReasons,
    fetchInventoryFromDb,
    testOracleConnection,
    fetchDemotableFromDb,
    initiateDemotable, 
    insertDemotable, 
    updateNameDemotable, 
    countDemotable
};