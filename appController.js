const express = require('express');
const appService = require('./appService');

const router = express.Router();
const currentUserEmail = 'gio@example';

// ----------------------------------------------------------
// API endpoints
// Modify or extend these routes based on your project's needs.
router.get('/check-db-connection', async (req, res) => {
    const isConnect = await appService.testOracleConnection();
    if (isConnect) {
        res.send('connected');
    } else {
        res.send('unable to connect');
    }
});

router.get('/demotable', async (req, res) => {
    const tableContent = await appService.fetchDemotableFromDb();
    res.json({data: tableContent});
});

router.post("/initiate-demotable", async (req, res) => {
    const initiateResult = await appService.initiateDemotable();
    if (initiateResult) {
        res.json({ success: true });
    } else {
        res.status(500).json({ success: false });
    }
});

router.post("/insert-demotable", async (req, res) => {
    const { id, name } = req.body;
    const insertResult = await appService.insertDemotable(id, name);
    if (insertResult) {
        res.json({ success: true });
    } else {
        res.status(500).json({ success: false });
    }
});

router.post("/update-name-demotable", async (req, res) => {
    const { oldName, newName } = req.body;
    const updateResult = await appService.updateNameDemotable(oldName, newName);
    if (updateResult) {
        res.json({ success: true });
    } else {
        res.status(500).json({ success: false });
    }
});

router.get('/count-demotable', async (req, res) => {
    const tableCount = await appService.countDemotable();
    if (tableCount >= 0) {
        res.json({ 
            success: true,  
            count: tableCount
        });
    } else {
        res.status(500).json({ 
            success: false, 
            count: tableCount
        });
    }
});

function sendInventoryError(res, error) {
    if (error.status === 400 || error.status === 404) {
        return res.status(error.status).json({ error: error.message });
    }
    if (error.errorNum === 1) {
        return res.status(409).json({ error: 'That batch ID already exists. Choose another ID.' });
    }
    if (error.errorNum === 2291) {
        return res.status(400).json({ error: 'The ingredient or storage location does not exist.' });
    }
    if (error.errorNum >= 1800 && error.errorNum <= 1899) {
        return res.status(400).json({ error: 'Please enter a valid date.' });
    }
    console.error('Inventory operation failed:', error);
    return res.status(500).json({ error: 'Unable to complete the inventory request. Please try again.' });
}

router.get('/ingredients', async (req, res) => {
    try {
        res.json({ data: await appService.fetchIngredients() });
    } catch (error) {
        sendInventoryError(res, error);
    }
});

router.get('/storage-locations', async (req, res) => {
    try {
        res.json({ data: await appService.fetchStorageLocations(currentUserEmail) });
    } catch (error) {
        sendInventoryError(res, error);
    }
});

router.post('/inventory', async (req, res) => {
    try {
        const batch = await appService.insertIngredientBatch(currentUserEmail, req.body);
        res.status(201).json({ success: true, message: 'Batch added successfully.', data: batch });
    } catch (error) {
        sendInventoryError(res, error);
    }
});

router.patch('/inventory/:batchID', async (req, res) => {
    const rawId = req.params.batchID;
    const batchID = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
    if (!Number.isSafeInteger(batchID) || batchID <= 0) {
        return res.status(400).json({ error: 'Batch ID must be a positive whole number.' });
    }
    try {
        const batch = await appService.updateIngredientBatch(currentUserEmail, batchID, req.body);
        res.json({ success: true, message: 'Batch updated successfully.', data: batch });
    } catch (error) {
        sendInventoryError(res, error);
    }
});

router.get('/recipes', async (req, res) => {
    try {
        const recipes = await appService.fetchRecipesFromDb();
        res.json({ data: recipes });
    } catch (error) {
        console.error('Failed to fetch recipes:', error);
        res.status(500).json({ error: 'Unable to load recipes.' });
    }
});

router.get('/recipes/by-ingredient', async (req, res) => {
    const ingredientName = req.query.ingredient;
    if (typeof ingredientName !== 'string' || ingredientName.trim() === '' || ingredientName.length > 100) {
        return res.status(400).json({ error: 'Please select an ingredient (up to 100 characters).' });
    }
    try {
        const recipes = await appService.fetchRecipesByIngredientFromDb(ingredientName);
        res.json({ data: recipes });
    } catch (error) {
        console.error('Failed to fetch recipes by ingredient:', error);
        res.status(500).json({ error: 'Unable to search recipes by ingredient.' });
    }
});

router.get('/recipes/projection', async (req, res) => {
    const allowed = ['recipeID', 'title', 'baseServings', 'preparationMinutes'];
    const columns = typeof req.query.columns === 'string' ? req.query.columns.split(',') : [];
    const ingredient = req.query.ingredient;
    if (columns.length === 0 || new Set(columns).size !== columns.length || !columns.every(column => allowed.includes(column))) {
        return res.status(400).json({ error: 'Select at least one valid recipe column.' });
    }
    if (ingredient !== undefined && (typeof ingredient !== 'string' || ingredient.trim() === '' || ingredient.length > 100)) {
        return res.status(400).json({ error: 'Please select a valid ingredient.' });
    }
    try {
        const recipes = await appService.fetchRecipeProjectionFromDb(columns, ingredient);
        res.json({ data: recipes });
    } catch (error) {
        console.error('Failed to project recipe columns:', error);
        res.status(500).json({ error: 'Unable to load selected recipe columns.' });
    }
});

router.delete('/recipes/:recipeID', async (req, res) => {
    const recipeID = Number(req.params.recipeID);
    if (!/^-?\d+$/.test(req.params.recipeID) || !Number.isSafeInteger(recipeID)) {
        return res.status(400).json({ error: 'Recipe ID must be an integer.' });
    }
    try {
        const deleted = await appService.deleteRecipeFromDb(recipeID);
        if (!deleted) {
            return res.status(404).json({ error: 'That recipe no longer exists. Please refresh recipes.' });
        }
        res.json({ success: true });
    } catch (error) {
        if (error.errorNum === 2292) {
            return res.status(409).json({ error: 'This recipe is still referenced by other records and cannot be deleted.' });
        }
        console.error('Failed to delete recipe:', error);
        res.status(500).json({ error: 'Unable to delete recipe. Please try again.' });
    }
});

router.get('/recipes/:recipeID/ingredients', async (req, res) => {
    const recipeID = Number(req.params.recipeID);
    if (!Number.isSafeInteger(recipeID)) {
        return res.status(400).json({ error: 'Recipe ID must be an integer.' });
    }

    try {
        const ingredients = await appService.fetchRecipeIngredientsFromDb(recipeID);
        res.json({ data: ingredients });
    } catch (error) {
        console.error('Failed to fetch recipe ingredients:', error);
        res.status(500).json({ error: 'Unable to load recipe ingredients.' });
    }
});

router.get('/recipes/:recipeID/steps', async (req, res) => {
    const recipeID = Number(req.params.recipeID);
    if (!Number.isSafeInteger(recipeID)) {
        return res.status(400).json({ error: 'Recipe ID must be an integer.' });
    }

    try {
        const steps = await appService.fetchRecipeStepsFromDb(recipeID);
        res.json({ data: steps });
    } catch (error) {
        console.error('Failed to fetch recipe steps:', error);
        res.status(500).json({ error: 'Unable to load recipe steps.' });
    }
});

router.get('/recipes/:recipeID/tools', async (req, res) => {
    const recipeID = Number(req.params.recipeID);
    if (!Number.isSafeInteger(recipeID)) {
        return res.status(400).json({ error: 'Recipe ID must be an integer.' });
    }

    try {
        const tools = await appService.fetchRecipeToolsFromDb(recipeID);
        res.json({ data: tools });
    } catch (error) {
        console.error('Failed to fetch recipe tools:', error);
        res.status(500).json({ error: 'Unable to load recipe tools.' });
    }
});

router.get('/cooking-sessions/with-selected-recipes', async (req, res) => {
    const ids = typeof req.query.recipeIDs === 'string' ? req.query.recipeIDs.split(',') : [];
    if (ids.length === 0 || ids.length > 1000 || ids.some(id => !/^-?\d+$/.test(id) || !Number.isSafeInteger(Number(id)))) {
        return res.status(400).json({ error: 'Select at least one recipe (up to 1000).' });
    }
    const recipeIDs = [...new Set(ids.map(Number))];
    await sendReport(res, () => appService.fetchSessionsWithSelectedRecipes(recipeIDs, currentUserEmail));
});

router.get('/cooking-sessions', async (req, res) => {
    try {
        const sessions = await appService.fetchCookingSessionsFromDb(currentUserEmail);
        res.json({ data: sessions });
    } catch (error) {
        console.error('Failed to fetch cooking sessions:', error);
        res.status(500).json({ error: 'Unable to load cooking sessions.' });
    }
});

router.post('/cooking-sessions', async (req, res) => {
    const { sessionID, cookedAt, notes = '' } = req.body || {};
    if (!Number.isSafeInteger(sessionID) || sessionID < 1) {
        return res.status(400).json({ error: 'Session ID must be a positive whole number.' });
    }
    // Compare the parsed date to the input to reject dates such as February 30.
    const date = typeof cookedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(cookedAt)
        ? new Date(`${cookedAt}:00Z`) : new Date(NaN);
    if (Number.isNaN(date.getTime()) || cookedAt.startsWith('0000') ||
        date.toISOString().slice(0, 16) !== cookedAt) {
        return res.status(400).json({ error: 'Please enter a valid cooking date and time.' });
    }
    if (typeof notes !== 'string' || notes.length > 4000) {
        return res.status(400).json({ error: 'Notes must be text up to 4000 characters.' });
    }

    try {
        await appService.createCookingSession(sessionID, cookedAt, currentUserEmail, notes);
        res.status(201).json({ success: true });
    } catch (error) {
        if (error.errorNum === 1) {
            return res.status(409).json({ error: 'That session ID already exists. Please choose another.' });
        }
        if (error.errorNum === 2291) {
            return res.status(400).json({ error: 'The current user does not exist.' });
        }
        console.error('Failed to create cooking session:', error);
        res.status(500).json({ error: 'Unable to save cooking session. Please try again.' });
    }
});

router.get('/cooking-sessions/:sessionID/recipes', async (req, res) => {
    const sessionID = Number(req.params.sessionID);
    if (!Number.isSafeInteger(sessionID)) {
        return res.status(400).json({ error: 'Session ID must be an integer.' });
    }
    try {
        const recipes = await appService.fetchSessionRecipesFromDb(sessionID, currentUserEmail);
        res.json({ data: recipes });
    } catch (error) {
        console.error('Failed to fetch session recipes:', error);
        res.status(500).json({ error: 'Unable to load recipes for this session.' });
    }
});

router.post('/cooking-sessions/:sessionID/recipes', async (req, res) => {
    const sessionID = Number(req.params.sessionID);
    const { recipeID, servingsPrepared } = req.body || {};
    if (!Number.isSafeInteger(sessionID) || !Number.isSafeInteger(recipeID)) {
        return res.status(400).json({ error: 'Session ID and recipe ID must be integers.' });
    }
    if (!Number.isSafeInteger(servingsPrepared) || servingsPrepared < 1) {
        return res.status(400).json({ error: 'Servings must be a positive whole number.' });
    }
    try {
        const added = await appService.addSessionRecipe(sessionID, recipeID, servingsPrepared, currentUserEmail);
        if (!added) {
            return res.status(404).json({ error: 'Cooking session not found for the current user.' });
        }
        res.status(201).json({ success: true });
    } catch (error) {
        if (error.errorNum === 1) {
            return res.status(409).json({ error: 'This recipe is already recorded for this session.' });
        }
        if (error.errorNum === 2291) {
            return res.status(400).json({ error: 'The session or recipe no longer exists. Please refresh.' });
        }
        console.error('Failed to add session recipe:', error);
        res.status(500).json({ error: 'Unable to save the prepared recipe. Please try again.' });
    }
});

router.get('/inventory', async (req, res) => {
    try {
        // Sample application user while developing the inventory page.
        const inventory = await appService.fetchInventoryFromDb(currentUserEmail);
        res.json({ data: inventory });
    } catch (error) {
        console.error('Failed to fetch inventory:', error);
        res.status(500).json({ error: 'Unable to load inventory.' });
    }
});

router.post('/inventory/filter', async (req, res) => {
    try {
        const conditions = req.body && req.body.conditions;
        const inventory = await appService.filterInventoryFromDb(currentUserEmail, conditions);
        res.json({ data: inventory });
    } catch (error) {
        sendInventoryError(res, error);
    }
});


// ----------------------------------------------------------
// Waste & Analytics (Jefferson)

async function sendReport(res, getData) {
    try {
        const rows = await getData();
        res.json({ data: rows });
    } catch (error) {
        console.error('Failed to load report:', error);
        res.status(500).json({ error: 'Unable to load the report. Please try again.' });
    }
}

router.get('/waste/categories', async (req, res) => {
    await sendReport(res, appService.wasteByCategory);
});

router.get('/waste/repeats', async (req, res) => {
    const min = Number(req.query.min);

    if (!Number.isInteger(min) || min < 1 || min > 1000) {
        return res.status(400).json({ error: 'Please enter a whole number from 1 to 1000.' });
    }

    await sendReport(res, () => appService.repeatWaste(min));
});

router.get('/waste/reasons', async (req, res) => {
    await sendReport(res, appService.commonReasons);
});


module.exports = router;
