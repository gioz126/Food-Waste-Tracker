const express = require('express');
const appService = require('./appService');

const router = express.Router();
const inventoryUserEmail = 'gio@example';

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
        res.json({ data: await appService.fetchStorageLocations(inventoryUserEmail) });
    } catch (error) {
        sendInventoryError(res, error);
    }
});

router.post('/inventory', async (req, res) => {
    try {
        const batch = await appService.insertIngredientBatch(inventoryUserEmail, req.body);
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
        const batch = await appService.updateIngredientBatch(inventoryUserEmail, batchID, req.body);
        res.json({ success: true, message: 'Batch updated successfully.', data: batch });
    } catch (error) {
        sendInventoryError(res, error);
    }
});

router.get('/inventory', async (req, res) => {
    try {
        // Sample application user while developing the inventory page.
        const inventory = await appService.fetchInventoryFromDb(inventoryUserEmail);
        res.json({ data: inventory });
    } catch (error) {
        console.error('Failed to fetch inventory:', error);
        res.status(500).json({ error: 'Unable to load inventory.' });
    }
});

router.post('/inventory/filter', async (req, res) => {
    try {
        const conditions = req.body && req.body.conditions;
        const inventory = await appService.filterInventoryFromDb(inventoryUserEmail, conditions);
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
        console.error('Failed to load waste report:', error);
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