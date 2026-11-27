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

// Query: JOIN recipes by ingredient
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

// Query: PROJECTION recipe columns
async function fetchRecipeProjectionFromDb(columns, ingredientName) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT ${columns.map(column => `r.${column} AS "${column}"`).join(', ')}
             FROM Recipe r
             ${ingredientName ? 'JOIN Requires q ON q.recipeID = r.recipeID WHERE q.ingredientName = :ingredientName' : ''}
             ORDER BY r.recipeID`,
            ingredientName ? { ingredientName } : {},
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

// Query: DIVISION users who cooked all selected recipes
async function fetchUsersWhoCookedSelectedRecipes(recipeIDs) {
    const binds = { recipeCount: recipeIDs.length };
    const placeholders = recipeIDs.map((id, index) => {
        binds[`recipe${index}`] = id;
        return `:recipe${index}`;
    }).join(', ');
    return getRows(
        `SELECT u.email AS "email", u.displayName AS "displayName"
         FROM "User" u
         JOIN CookingSession s ON s.email = u.email
         JOIN Prepares p ON p.sessionID = s.sessionID
         WHERE p.recipeID IN (${placeholders})
         GROUP BY u.email, u.displayName
         HAVING COUNT(DISTINCT p.recipeID) = :recipeCount
         ORDER BY u.email`,
        binds
    );
}

// Query: DELETE recipe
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

async function fetchCookingSessionsFromDb() {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT sessionID AS "sessionID",
                    TO_CHAR(cookedAt, 'YYYY-MM-DD HH24:MI:SS') AS "cookedAt",
                    email AS "email", notes AS "notes"
             FROM CookingSession
             ORDER BY cookedAt DESC NULLS LAST, sessionID DESC`,
            [],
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

async function fetchSessionRecipesFromDb(sessionID) {
    return withOracleDB(async (connection) => {
        const result = await connection.execute(
            `SELECT r.recipeID AS "recipeID", r.title AS "title",
                    p.servingsPrepared AS "servingsPrepared"
             FROM Prepares p
             JOIN Recipe r ON r.recipeID = p.recipeID
             WHERE p.sessionID = :sessionID
             ORDER BY r.recipeID`,
            { sessionID },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        return result.rows;
    });
}

async function addSessionRecipe(sessionID, recipeID, servingsPrepared) {
    return withOracleDB(async (connection) => {
        await connection.execute(
            `INSERT INTO Prepares (sessionID, recipeID, servingsPrepared)
             VALUES (:sessionID, :recipeID, :servingsPrepared)`,
            { sessionID, recipeID, servingsPrepared },
            { autoCommit: true }
        );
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
    wasteByCategory,
    repeatWaste,
    commonReasons,
    fetchInventoryFromDb,
    fetchRecipesFromDb,
    fetchIngredientsFromDb,
    fetchRecipesByIngredientFromDb,
    fetchRecipeProjectionFromDb,
    fetchUsersWhoCookedSelectedRecipes,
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
