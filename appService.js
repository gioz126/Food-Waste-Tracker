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
    return filterInventoryFromDb(email, []);
}

const FILTER_FIELDS = {
    category: { column: 'i.category', type: 'text' },
    ingredientName: { column: 'b.ingredientName', type: 'text' },
    storageID: { column: 'b.storageID', type: 'int' },
    remainingQuantity: { column: 'b.remainingQuantity', type: 'number' },
    bestBeforeDate: { column: 'b.bestBeforeDate', type: 'date' }
};

const TEXT_OPERATORS = ['=', '<>'];
const RANGE_OPERATORS = ['=', '<>', '<', '<=', '>', '>='];

// Query 4: selection
async function filterInventoryFromDb(email, conditions = []) {
    if (typeof email !== 'string' || email.trim() === '') {
        throw new Error('An application user email is required to fetch inventory.');
    }
    if (!Array.isArray(conditions)) {
        throw batchInputError('Conditions must be an array.');
    }

    const binds = { email: email.trim() };
    const parts = [];

    for (let i = 0; i < conditions.length; i++) {
        const cond = conditions[i];
        if (!cond || typeof cond !== 'object' || Array.isArray(cond)) {
            throw batchInputError('Each filter condition must be an object.');
        }
        if (!Object.hasOwn(FILTER_FIELDS, cond.field)) {
            throw batchInputError(`Unsupported filter field: ${cond.field}.`);
        }

        const { column, type } = FILTER_FIELDS[cond.field];
        const allowedOps = (type === 'number' || type === 'date') ? RANGE_OPERATORS : TEXT_OPERATORS;
        if (!allowedOps.includes(cond.operator)) {
            throw batchInputError(`Unsupported operator "${cond.operator}" for ${cond.field}.`);
        }

        let bindValue;
        if (type === 'text') {
            if (typeof cond.value !== 'string' || !cond.value.trim() || cond.value.trim().length > 100) {
                throw batchInputError(`Enter a valid text value for ${cond.field}.`);
            }
            bindValue = cond.value.trim();
        } else if (type === 'int') {
            if (!Number.isSafeInteger(cond.value) || cond.value <= 0) {
                throw batchInputError('Storage ID must be a positive whole number.');
            }
            bindValue = cond.value;
        } else if (type === 'number') {
            if (!isValidQuantity(cond.value, true)) {
                throw batchInputError('Remaining quantity must be between 0 and 999999999.999, with at most three decimal places.');
            }
            bindValue = cond.value;
        } else if (type === 'date') {
            if (!isValidDateString(cond.value)) {
                throw batchInputError('Date filter must use YYYY-MM-DD.');
            }
            bindValue = cond.value;
        }

        const bindName = `v${i}`;
        binds[bindName] = bindValue;
        const rhs = type === 'date' ? `TO_DATE(:${bindName}, 'FXYYYY-MM-DD')` : `:${bindName}`;
        const clause = `${column} ${cond.operator} ${rhs}`;

        if (i === 0) {
            parts.push(clause);
        } else {
            if (cond.connector !== 'AND' && cond.connector !== 'OR') {
                throw batchInputError('Connector between conditions must be AND or OR.');
            }
            parts.push(`${cond.connector} ${clause}`);
        }
    }

    const filterSql = parts.length > 0 ? ` AND (${parts.join(' ')})` : '';
    return await withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT b.batchID AS "batchID",
                    i.ingredientName AS "ingredientName",
                    i.category AS "category",
                    b.quantityAdded AS "quantityAdded",
                    b.remainingQuantity AS "remainingQuantity",
                    i.baseUnit AS "baseUnit",
                    b.storageID AS "storageID",
                    s.locationName AS "locationName",
                    TO_CHAR(b.bestBeforeDate, 'YYYY-MM-DD') AS "bestBeforeDate",
                    TO_CHAR(b.openedDate, 'YYYY-MM-DD') AS "openedDate",
                    b.openedQuantity AS "openedQuantity"
             FROM IngredientBatch b
             JOIN Ingredient i ON i.ingredientName = b.ingredientName
             JOIN StorageLocation s ON s.storageID = b.storageID
             WHERE s.email = :email${filterSql}
             ORDER BY b.bestBeforeDate NULLS LAST, b.batchID`,
            binds,
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

function batchInputError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

const EDITABLE_BATCH_FIELDS = {
    ingredientName: 'ingredientName = :ingredientName',
    storageID: 'storageID = :storageID',
    quantityAdded: 'quantityAdded = :quantityAdded',
    bestBeforeDate: "bestBeforeDate = TO_DATE(:bestBeforeDate, 'FXYYYY-MM-DD')",
    openedDate: "openedDate = TO_DATE(:openedDate, 'FXYYYY-MM-DD')",
    openedQuantity: 'openedQuantity = :openedQuantity'
};

function isValidQuantity(value, allowZero = false) {
    return typeof value === 'number' && Number.isFinite(value) &&
        (allowZero ? value >= 0 : value > 0) &&
        value <= 999999999.999 &&
        Math.abs(value * 1000 - Math.round(value * 1000)) <= 0.0001;
}

function isValidDateString(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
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

// Query 1: insert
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

// Query 2: update
async function updateIngredientBatch(email, batchID, changes) {
    if (typeof email !== 'string' || !email.trim()) {
        throw new Error('An application user email is required to update inventory.');
    }
    if (!Number.isSafeInteger(batchID) || batchID <= 0) {
        throw batchInputError('Batch ID must be a positive whole number.');
    }
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
        throw batchInputError('Provide a JSON object of fields to update.');
    }

    const keys = Object.keys(changes);
    if (keys.length === 0) {
        throw batchInputError('Provide at least one field to update.');
    }
    if (Object.hasOwn(changes, 'batchID')) {
        throw batchInputError('Batch ID cannot be changed.');
    }
    if (Object.hasOwn(changes, 'remainingQuantity')) {
        throw batchInputError('Remaining quantity is calculated automatically and cannot be edited directly.');
    }
    const unknownKey = keys.find((key) => !Object.hasOwn(EDITABLE_BATCH_FIELDS, key));
    if (unknownKey) {
        throw batchInputError(`Unknown field: ${unknownKey}.`);
    }

    const values = {};
    for (const key of keys) {
        const value = changes[key];
        if (key === 'ingredientName') {
            if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) {
                throw batchInputError('Please choose an ingredient.');
            }
            values.ingredientName = value.trim();
        } else if (key === 'storageID') {
            if (!Number.isSafeInteger(value) || value <= 0) {
                throw batchInputError('Storage ID must be a positive whole number.');
            }
            values.storageID = value;
        } else if (key === 'quantityAdded') {
            if (!isValidQuantity(value)) {
                throw batchInputError('Quantity added must be a positive number up to 999999999.999, with at most three decimal places.');
            }
            values.quantityAdded = value;
        } else if (key === 'openedQuantity') {
            if (value !== null && !isValidQuantity(value, true)) {
                throw batchInputError('Opened quantity must be null or between 0 and 999999999.999, with at most three decimal places.');
            }
            values.openedQuantity = value;
        } else if (key === 'bestBeforeDate' || key === 'openedDate') {
            if (value !== null && !isValidDateString(value)) {
                throw batchInputError('Dates must be null or use YYYY-MM-DD.');
            }
            values[key] = value;
        }
    }

    const userEmail = email.trim();
    return withOracleDB(async (connection) => {
        try {
            const existing = await connection.execute(
                `SELECT b.quantityAdded AS "quantityAdded",
                        b.openedQuantity AS "openedQuantity"
                 FROM IngredientBatch b
                 JOIN StorageLocation s ON s.storageID = b.storageID
                 WHERE b.batchID = :batchID AND s.email = :email
                 FOR UPDATE OF b.batchID`,
                { batchID, email: userEmail },
                { outFormat: oracledb.OUT_FORMAT_OBJECT }
            );
            if (existing.rows.length === 0) {
                throw batchInputError('Batch not found.', 404);
            }

            const current = existing.rows[0];
            const nextQuantityAdded = 'quantityAdded' in values ? values.quantityAdded : current.quantityAdded;
            const nextOpened = 'openedQuantity' in values ? values.openedQuantity : (current.openedQuantity ?? null);

            if (nextOpened !== null && nextOpened > nextQuantityAdded) {
                throw batchInputError('Opened quantity cannot exceed quantity added.');
            }

            const setClauses = keys.map((key) => EDITABLE_BATCH_FIELDS[key]);
            if ('quantityAdded' in values) {
                const consumed = await connection.execute(
                    `SELECT SUM(quantityUsed) AS "used" FROM Consumes WHERE batchID = :batchID`,
                    { batchID },
                    { outFormat: oracledb.OUT_FORMAT_OBJECT }
                );
                const discarded = await connection.execute(
                    `SELECT SUM(quantityDiscarded) AS "wasted" FROM WasteEvent WHERE batchID = :batchID`,
                    { batchID },
                    { outFormat: oracledb.OUT_FORMAT_OBJECT }
                );
                const used = consumed.rows[0].used ?? 0;
                const wasted = discarded.rows[0].wasted ?? 0;
                const computedRemaining = Math.round((values.quantityAdded - used - wasted) * 1000) / 1000;
                if (computedRemaining < 0) {
                    throw batchInputError(
                        `Quantity added cannot be less than recorded consumption and waste (${(used + wasted).toFixed(3)}).`
                    );
                }
                setClauses.push('remainingQuantity = :remainingQuantity');
                values.remainingQuantity = computedRemaining;
            }

            if ('storageID' in values) {
                const storage = await connection.execute(
                    'SELECT storageID FROM StorageLocation WHERE storageID = :storageID AND email = :email',
                    { storageID: values.storageID, email: userEmail }
                );
                if (storage.rows.length === 0) {
                    throw batchInputError('Choose an existing storage location belonging to the current user.');
                }
            }

            if ('ingredientName' in values) {
                const ingredient = await connection.execute(
                    'SELECT ingredientName FROM Ingredient WHERE ingredientName = :ingredientName',
                    { ingredientName: values.ingredientName }
                );
                if (ingredient.rows.length === 0) {
                    throw batchInputError('Choose an existing ingredient.');
                }
            }

            await connection.execute(
                `UPDATE IngredientBatch SET ${setClauses.join(', ')} WHERE batchID = :batchID`,
                { ...values, batchID }
            );
            await connection.commit();
            return { batchID };
        } catch (err) {
            await connection.rollback().catch(() => {});
            throw err;
        }
    });
}

async function fetchRecipesFromDb() {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT recipeID AS "recipeID", title AS "title",
                    baseServings AS "baseServings", preparationMinutes AS "preparationMinutes"
             FROM Recipe
             ORDER BY recipeID`,
            [],
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

async function fetchIngredientsFromDb() {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            'SELECT ingredientName AS "ingredientName" FROM Ingredient ORDER BY ingredientName',
            [],
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

// Query 6: join
async function fetchRecipesByIngredientFromDb(ingredientName) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT r.recipeID AS "recipeID", r.title AS "title",
                    r.baseServings AS "baseServings", r.preparationMinutes AS "preparationMinutes"
             FROM Recipe r
             JOIN Requires q ON q.recipeID = r.recipeID
             WHERE q.ingredientName = :ingredientName
             ORDER BY r.recipeID`,
            { ingredientName },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

// table and column choices for query 5
async function fetchProjectionSchema() {
    return getRows(`SELECT t.table_name AS "tableName", c.column_name AS "columnName",
                          c.data_type AS "dataType"
                   FROM user_tables t JOIN user_tab_columns c ON c.table_name = t.table_name
                   ORDER BY t.table_name, c.column_id`);
}

// Query 5: projection
async function fetchProjectionFromDb(table, columns, email) {
    const attributes = (await fetchProjectionSchema()).filter(column => column.tableName === table);
    if (!attributes.length || !Array.isArray(columns) || !columns.length ||
        new Set(columns).size !== columns.length ||
        !columns.every(name => attributes.some(column => column.columnName === name))) {
        const error = new Error('Choose a valid table and at least one of its columns.');
        error.status = 400;
        throw error;
    }

    const quote = name => '"' + name.replace(/"/g, '""') + '"';
    const storageOwner = 't."STORAGEID" IN (SELECT storageID FROM StorageLocation WHERE email = :email)';
    const batchOwner = `t."BATCHID" IN (SELECT b.batchID FROM IngredientBatch b
                        JOIN StorageLocation s ON s.storageID = b.storageID WHERE s.email = :email)`;
    const sessionOwner = 't."SESSIONID" IN (SELECT sessionID FROM CookingSession WHERE email = :email)';
    const scopes = {
        INGREDIENTBATCH: storageOwner, COLDSTORAGE: storageOwner, AMBIENTSTORAGE: storageOwner,
        WASTEEVENT: batchOwner, PREPARES: sessionOwner, CONSUMES: `${batchOwner} AND ${sessionOwner}`
    };
    const emailColumn = attributes.find(column => column.columnName.toUpperCase() === 'EMAIL');
    const scope = emailColumn ? `t.${quote(emailColumn.columnName)} = :email`
        : Object.hasOwn(scopes, table) ? scopes[table] : '';
    const selected = columns.map(name => attributes.find(column => column.columnName === name));
    const fields = selected.map(({ columnName, dataType }) => {
        const field = `t.${quote(columnName)}`;
        return /^(DATE|TIMESTAMP)/.test(dataType)
            ? `TO_CHAR(${field}, 'YYYY-MM-DD HH24:MI:SS') AS ${quote(columnName)}` : field;
    });
    const fetchInfo = Object.fromEntries(selected.filter(column => ['CLOB', 'NCLOB'].includes(column.dataType))
        .map(column => [column.columnName, { type: oracledb.STRING }]));
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT ${fields.join(', ')} FROM ${quote(table)} t${scope ? ` WHERE ${scope}` : ''}`,
            scope ? { email } : {},
            { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo }
        );
        return result.rows;
    });
}

// Query 10: division
async function fetchSessionsWithSelectedRecipes(recipeIDs, email) {
    const binds = { email, recipeCount: recipeIDs.length };
    const placeholders = recipeIDs.map((id, index) => {
        binds[`recipe${index}`] = id;
        return `:recipe${index}`;
    }).join(', ');
    return getRows(
        `SELECT s.sessionID AS "sessionID",
                TO_CHAR(s.cookedAt, 'YYYY-MM-DD HH24:MI:SS') AS "cookedAt"
         FROM CookingSession s
         JOIN Prepares p ON p.sessionID = s.sessionID
         WHERE s.email = :email AND p.recipeID IN (${placeholders})
         GROUP BY s.sessionID, s.cookedAt
         HAVING COUNT(DISTINCT p.recipeID) = :recipeCount
         ORDER BY s.cookedAt DESC NULLS LAST, s.sessionID DESC`,
        binds
    );
}

// Query 3: delete (with cascade)
async function deleteRecipeFromDb(recipeID) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            'DELETE FROM Recipe WHERE recipeID = :recipeID',
            { recipeID },
            { autoCommit: true }
        );
        return result.rowsAffected === 1;
    });
}

async function fetchRecipeIngredientsFromDb(recipeID) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT r.ingredientName AS "ingredientName",
                    r.quantityRequired AS "quantityRequired",
                    i.baseUnit AS "baseUnit"
             FROM Requires r
             JOIN Ingredient i ON i.ingredientName = r.ingredientName
             WHERE r.recipeID = :recipeID
             ORDER BY r.ingredientName`,
            { recipeID },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

async function fetchRecipeStepsFromDb(recipeID) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT stepNumber AS "stepNumber",
                    instructionText AS "instructionText",
                    durationMinutes AS "durationMinutes"
             FROM RecipeStep
             WHERE recipeID = :recipeID
             ORDER BY stepNumber`,
            { recipeID },
            {
                outFormat: oracledb.OUT_FORMAT_OBJECT,
                // Read the CLOB as text before the database connection closes.
                fetchInfo: { instructionText: { type: oracledb.STRING } }
            }
        );
        return result.rows;
    });
}

async function fetchRecipeToolsFromDb(recipeID) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT t.toolID AS "toolID", t.toolName AS "toolName",
                    t.description AS "description"
             FROM Uses u
             JOIN CookingTool t ON t.toolID = u.toolID
             WHERE u.recipeID = :recipeID
             ORDER BY t.toolName, t.toolID`,
            { recipeID },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

async function fetchCookingSessionsFromDb(email) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT sessionID AS "sessionID",
                    TO_CHAR(cookedAt, 'YYYY-MM-DD HH24:MI:SS') AS "cookedAt",
                    notes AS "notes"
             FROM CookingSession
             WHERE email = :email
             ORDER BY cookedAt DESC NULLS LAST, sessionID DESC`,
            { email },
            {
                outFormat: oracledb.OUT_FORMAT_OBJECT,
                // Read the CLOB as text before the database connection closes.
                fetchInfo: { notes: { type: oracledb.STRING } }
            }
        );
        return result.rows;
    });
}

async function createCookingSession(sessionID, cookedAt, email, notes) {
    return withOracleDB(async (connection) => {
        await connection.execute(
            `INSERT INTO CookingSession (sessionID, cookedAt, email, notes)
             VALUES (:sessionID, TO_TIMESTAMP(:cookedAt, 'YYYY-MM-DD"T"HH24:MI'), :email, :notes)`,
            { sessionID, cookedAt, email, notes: notes || null },
            { autoCommit: true }
        );
    });
}

async function fetchSessionRecipesFromDb(sessionID, email) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT r.recipeID AS "recipeID", r.title AS "title",
                    p.servingsPrepared AS "servingsPrepared"
             FROM Prepares p
             JOIN Recipe r ON r.recipeID = p.recipeID
             JOIN CookingSession s ON s.sessionID = p.sessionID
             WHERE p.sessionID = :sessionID AND s.email = :email
             ORDER BY r.recipeID`,
            { sessionID, email },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

async function addSessionRecipe(sessionID, recipeID, servingsPrepared, email) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `INSERT INTO Prepares (sessionID, recipeID, servingsPrepared)
             SELECT s.sessionID, :recipeID, :servingsPrepared
             FROM CookingSession s
             WHERE s.sessionID = :sessionID AND s.email = :email`,
            { sessionID, recipeID, servingsPrepared, email },
            { autoCommit: true }
        );
        return result.rowsAffected === 1;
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
async function wasteByCategory(email) {
    return getRows(
        `SELECT i.category AS "category",
                i.baseUnit AS "unit",
                COUNT(*) AS "times",
                SUM(w.quantityDiscarded) AS "total"
         FROM WasteEvent w
         JOIN IngredientBatch b ON b.batchID = w.batchID
         JOIN StorageLocation s ON s.storageID = b.storageID
         JOIN Ingredient i ON i.ingredientName = b.ingredientName
         WHERE s.email = :email
         GROUP BY i.category, i.baseUnit
         ORDER BY SUM(w.quantityDiscarded) DESC, i.category`,
        { email }
    );
}

// Query 8: aggregation with HAVING
async function repeatWaste(email, min) {
    return getRows(
        `SELECT b.ingredientName AS "name",
                COUNT(*) AS "times",
                TO_CHAR(MAX(w.discardedDate), 'YYYY-MM-DD') AS "lastDate"
         FROM WasteEvent w
         JOIN IngredientBatch b ON b.batchID = w.batchID
         JOIN StorageLocation s ON s.storageID = b.storageID
         WHERE s.email = :email
         GROUP BY b.ingredientName
         HAVING COUNT(*) >= :minTimes
         ORDER BY COUNT(*) DESC, b.ingredientName`,
        { email, minTimes: min }
    );
}

// Query 9: nested aggregation with GROUP BY
async function commonReasons(email) {
    return getRows(
        `SELECT w.reason AS "reason",
                COUNT(*) AS "times"
         FROM WasteEvent w
         JOIN IngredientBatch b ON b.batchID = w.batchID
         JOIN StorageLocation s ON s.storageID = b.storageID
         WHERE s.email = :email AND w.reason IS NOT NULL
         GROUP BY w.reason
         HAVING COUNT(*) > (SELECT AVG(COUNT(*))
                            FROM WasteEvent w2
                            JOIN IngredientBatch b2 ON b2.batchID = w2.batchID
                            JOIN StorageLocation s2 ON s2.storageID = b2.storageID
                            WHERE s2.email = :email AND w2.reason IS NOT NULL
                            GROUP BY w2.reason)
         ORDER BY COUNT(*) DESC, w.reason`,
        { email }
    );
}

module.exports = {
    fetchIngredients,
    fetchStorageLocations,
    insertIngredientBatch,
    updateIngredientBatch,
    wasteByCategory,
    repeatWaste,
    commonReasons,
    fetchInventoryFromDb,
    filterInventoryFromDb,
    fetchRecipesFromDb,
    fetchIngredientsFromDb,
    fetchRecipesByIngredientFromDb,
    fetchProjectionSchema,
    fetchProjectionFromDb,
    fetchSessionsWithSelectedRecipes,
    deleteRecipeFromDb,
    fetchRecipeIngredientsFromDb,
    fetchRecipeStepsFromDb,
    fetchRecipeToolsFromDb,
    fetchCookingSessionsFromDb,
    createCookingSession,
    fetchSessionRecipesFromDb,
    addSessionRecipe,
    testOracleConnection,
    fetchDemotableFromDb,
    initiateDemotable, 
    insertDemotable, 
    updateNameDemotable, 
    countDemotable
};
