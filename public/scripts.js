let selectedBatch = null;
let availableIngredients = [];
let availableLocations = [];

function populateBatchSelects(ingredientSelect, storageSelect, ingredients, locations) {
    const currentIngredient = ingredientSelect.value;
    const currentStorage = storageSelect.value;
    ingredientSelect.replaceChildren(new Option('Choose an ingredient', ''));
    storageSelect.replaceChildren(new Option('Choose a location', ''));
    for (const item of ingredients) {
        ingredientSelect.add(new Option(`${item.ingredientName} (${item.baseUnit || 'unit unspecified'})`, item.ingredientName));
    }
    for (const location of locations) {
        storageSelect.add(new Option(location.locationName, location.storageID));
    }
    if (currentIngredient) ingredientSelect.value = currentIngredient;
    if (currentStorage) storageSelect.value = currentStorage;
}

async function loadBatchOptions() {
    const fields = document.getElementById('batchFields');
    const reload = document.getElementById('reloadBatchOptions');
    const status = document.getElementById('batchOptionsStatus');
    fields.disabled = true;
    reload.disabled = true;
    status.textContent = 'Loading choices…';
    try {
        const [ingredientResponse, storageResponse] = await Promise.all([
            fetch('/ingredients'), fetch('/storage-locations')
        ]);
        if (!ingredientResponse.ok || !storageResponse.ok) throw new Error('Unable to load choices.');
        const ingredients = (await ingredientResponse.json()).data;
        const locations = (await storageResponse.json()).data;
        availableIngredients = ingredients;
        availableLocations = locations;
        populateBatchSelects(
            document.getElementById('batchIngredient'),
            document.getElementById('batchStorage'),
            ingredients,
            locations
        );
        populateBatchSelects(
            document.getElementById('editIngredient'),
            document.getElementById('editStorage'),
            ingredients,
            locations
        );
        refreshFilterDropdowns();
        if (selectedBatch) {
            const editIngredient = document.getElementById('editIngredient');
            const editStorage = document.getElementById('editStorage');
            if (!editIngredient.value) editIngredient.value = selectedBatch.ingredientName;
            if (!editStorage.value) editStorage.value = String(selectedBatch.storageID);
        }
        if (!ingredients.length || !locations.length) {
            status.textContent = 'An ingredient and a storage location are needed before adding a batch.';
        } else {
            fields.disabled = false;
            status.textContent = '';
        }
    } catch (error) {
        status.textContent = 'Unable to load ingredients or storage locations. Click Reload choices to try again.';
    } finally {
        reload.disabled = false;
    }
}

async function addBatch(event) {
    event.preventDefault();
    const form = document.getElementById('addBatchForm');
    const fields = document.getElementById('batchFields');
    if (fields.disabled || !form.reportValidity()) return;
    const status = document.getElementById('addBatchStatus');
    const reload = document.getElementById('reloadBatchOptions');
    const batch = {
        batchID: Number(document.getElementById('batchId').value),
        ingredientName: document.getElementById('batchIngredient').value,
        storageID: Number(document.getElementById('batchStorage').value),
        quantityAdded: Number(document.getElementById('batchQuantity').value),
        bestBeforeDate: document.getElementById('batchBestBefore').value || null
    };
    fields.disabled = true;
    reload.disabled = true;
    status.textContent = 'Saving batch…';
    try {
        const response = await fetch('/inventory', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(batch)
        });
        const result = await response.json();
        if (!response.ok) {
            status.textContent = result.error || 'Unable to add the batch.';
            return;
        }
        status.textContent = `Batch ${batch.batchID} added successfully.`;
        form.reset();
        await fetchAndDisplayInventory();
    } catch (error) {
        status.textContent = 'Could not confirm the save. Refresh inventory before retrying.';
    } finally {
        fields.disabled = false;
        reload.disabled = false;
    }
}

function renderInventoryRows(batches) {
    const body = document.getElementById('inventoryBody');
    body.replaceChildren();
    const fields = ['batchID', 'ingredientName', 'remainingQuantity',
        'baseUnit', 'locationName', 'bestBeforeDate'];
    for (const batch of batches) {
        const row = body.insertRow();
        for (const field of fields) {
            // textContent safely displays database values without interpreting HTML.
            row.insertCell().textContent = batch[field] ?? '—';
        }
        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.textContent = 'Edit';
        editButton.addEventListener('click', () => openBatchEditor(batch));
        row.insertCell().appendChild(editButton);
    }
}

// Load inventory from the backend and render object rows returned by Oracle.
async function fetchAndDisplayInventory() {
    const table = document.getElementById('inventoryTable');
    const body = document.getElementById('inventoryBody');
    const status = document.getElementById('inventoryStatus');
    const refresh = document.getElementById('refreshInventory');

    refresh.disabled = true;
    table.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading inventory…';
    body.replaceChildren();

    try {
        const response = await fetch('/inventory');
        if (!response.ok) {
            throw new Error('Inventory request failed.');
        }
        const payload = await response.json();
        if (!Array.isArray(payload.data)) {
            throw new Error('Invalid inventory response.');
        }

        renderInventoryRows(payload.data);
        status.textContent = payload.data.length === 0
            ? 'No inventory batches found.'
            : `${payload.data.length} inventory ${payload.data.length === 1 ? 'batch' : 'batches'} loaded.`;
    } catch (error) {
        body.replaceChildren();
        status.textContent = 'Unable to load inventory. Please try Refresh inventory again.';
        console.error('Failed to load inventory:', error);
    } finally {
        refresh.disabled = false;
        table.setAttribute('aria-busy', 'false');
    }
}

const FILTER_FIELD_OPTIONS = [
    ['category', 'Category'],
    ['ingredientName', 'Ingredient'],
    ['storageID', 'Storage location'],
    ['remainingQuantity', 'Remaining quantity'],
    ['bestBeforeDate', 'Best-before date']
];

const TEXT_FILTER_OPS = [
    ['=', 'equals (=)'],
    ['<>', 'does not equal (<>)']
];

const RANGE_FILTER_OPS = [
    ['=', 'equals (=)'],
    ['<>', 'does not equal (<>)'],
    ['<', 'less than (<)'],
    ['<=', 'at most (<=)'],
    ['>', 'greater than (>)'],
    ['>=', 'at least (>=)']
];

function buildFilterValueControl(field, currentValue = '') {
    if (field === 'category' || field === 'ingredientName' || field === 'storageID') {
        const select = document.createElement('select');
        select.className = 'filter-value';
        select.required = true;
        select.add(new Option('Choose a value', ''));
        if (field === 'category') {
            const categories = [...new Set(availableIngredients.map((i) => i.category).filter(Boolean))].sort();
            for (const category of categories) {
                select.add(new Option(category, category));
            }
        } else if (field === 'ingredientName') {
            for (const item of availableIngredients) {
                select.add(new Option(item.ingredientName, item.ingredientName));
            }
        } else {
            for (const loc of availableLocations) {
                select.add(new Option(loc.locationName, String(loc.storageID)));
            }
        }
        if (currentValue) select.value = currentValue;
        return select;
    }

    const input = document.createElement('input');
    input.className = 'filter-value';
    input.required = true;
    if (field === 'remainingQuantity') {
        input.type = 'number';
        input.min = '0';
        input.max = '999999999.999';
        input.step = '0.001';
    } else {
        input.type = 'date';
        input.min = '0001-01-01';
        input.max = '9999-12-31';
    }
    input.value = currentValue;
    return input;
}

function updateFilterRowControls(row, preserveValue = false) {
    const field = row.querySelector('.filter-field').value;
    const opSelect = row.querySelector('.filter-operator');
    const prevOp = opSelect.value;
    const ops = (field === 'remainingQuantity' || field === 'bestBeforeDate') ? RANGE_FILTER_OPS : TEXT_FILTER_OPS;
    opSelect.replaceChildren();
    for (const [value, label] of ops) {
        opSelect.add(new Option(label, value));
    }
    if (ops.some(([value]) => value === prevOp)) {
        opSelect.value = prevOp;
    }

    const oldControl = row.querySelector('.filter-value');
    const currentValue = preserveValue && oldControl ? oldControl.value : '';
    const newControl = buildFilterValueControl(field, currentValue);
    oldControl.replaceWith(newControl);
}

function updateFilterConnectors() {
    const rows = document.querySelectorAll('#filterConditions .filter-row');
    rows.forEach((row, index) => {
        const connector = row.querySelector('.filter-connector');
        connector.hidden = index === 0;
    });
}

function refreshFilterDropdowns() {
    const rows = document.querySelectorAll('#filterConditions .filter-row');
    for (const row of rows) {
        const field = row.querySelector('.filter-field').value;
        if (field === 'category' || field === 'ingredientName' || field === 'storageID') {
            updateFilterRowControls(row, true);
        }
    }
}

function addFilterConditionRow() {
    const container = document.getElementById('filterConditions');
    const row = document.createElement('p');
    row.className = 'filter-row';

    const connector = document.createElement('select');
    connector.className = 'filter-connector';
    connector.setAttribute('aria-label', 'Connector');
    connector.add(new Option('AND', 'AND'));
    connector.add(new Option('OR', 'OR'));

    const fieldSelect = document.createElement('select');
    fieldSelect.className = 'filter-field';
    fieldSelect.setAttribute('aria-label', 'Filter field');
    for (const [value, label] of FILTER_FIELD_OPTIONS) {
        fieldSelect.add(new Option(label, value));
    }

    const opSelect = document.createElement('select');
    opSelect.className = 'filter-operator';
    opSelect.setAttribute('aria-label', 'Operator');

    const valuePlaceholder = document.createElement('span');
    valuePlaceholder.className = 'filter-value';

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.textContent = 'Remove';
    removeButton.addEventListener('click', () => {
        row.remove();
        updateFilterConnectors();
    });

    fieldSelect.addEventListener('change', () => updateFilterRowControls(row, false));

    row.append(connector, ' ', fieldSelect, ' ', opSelect, ' ', valuePlaceholder, ' ', removeButton);
    container.appendChild(row);
    updateFilterRowControls(row, false);
    updateFilterConnectors();
}

async function applyInventoryFilter(event) {
    event.preventDefault();
    const form = document.getElementById('filterInventoryForm');
    const fields = document.getElementById('filterFields');
    if (fields.disabled || !form.reportValidity()) return;

    const filterStatus = document.getElementById('filterStatus');
    const inventoryStatus = document.getElementById('inventoryStatus');
    const rows = document.querySelectorAll('#filterConditions .filter-row');
    const conditions = [];

    rows.forEach((row, index) => {
        const field = row.querySelector('.filter-field').value;
        const operator = row.querySelector('.filter-operator').value;
        const rawValue = row.querySelector('.filter-value').value;
        const value = (field === 'storageID' || field === 'remainingQuantity') ? Number(rawValue) : rawValue;
        const cond = { field, operator, value };
        if (index > 0) {
            cond.connector = row.querySelector('.filter-connector').value;
        }
        conditions.push(cond);
    });

    fields.disabled = true;
    filterStatus.textContent = 'Filtering inventory…';
    try {
        const response = await fetch('/inventory/filter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ conditions })
        });
        const result = await response.json();
        if (!response.ok) {
            filterStatus.textContent = result.error || 'Unable to filter inventory.';
            return;
        }
        renderInventoryRows(result.data);
        filterStatus.textContent = '';
        inventoryStatus.textContent = result.data.length === 0
            ? 'No matching inventory batches found.'
            : `${result.data.length} matching ${result.data.length === 1 ? 'batch' : 'batches'} found.`;
    } catch (error) {
        filterStatus.textContent = 'Unable to filter inventory. Please try again.';
    } finally {
        fields.disabled = false;
    }
}

function clearInventoryFilter() {
    document.getElementById('filterConditions').replaceChildren();
    document.getElementById('filterStatus').textContent = '';
    addFilterConditionRow();
    fetchAndDisplayInventory();
}

function openBatchEditor(batch) {
    selectedBatch = {
        batchID: batch.batchID,
        ingredientName: batch.ingredientName,
        storageID: batch.storageID,
        quantityAdded: batch.quantityAdded,
        bestBeforeDate: batch.bestBeforeDate ?? null,
        openedDate: batch.openedDate ?? null,
        openedQuantity: batch.openedQuantity ?? null
    };

    document.getElementById('editBatchHeading').textContent = `Edit batch ${batch.batchID}`;
    document.getElementById('editBatchId').textContent = batch.batchID;
    document.getElementById('editRemaining').textContent = batch.baseUnit
        ? `${batch.remainingQuantity} ${batch.baseUnit}`
        : batch.remainingQuantity;
    document.getElementById('editIngredient').value = selectedBatch.ingredientName;
    document.getElementById('editStorage').value = String(selectedBatch.storageID);
    document.getElementById('editQuantityAdded').value = selectedBatch.quantityAdded;
    document.getElementById('editBestBefore').value = selectedBatch.bestBeforeDate ?? '';
    document.getElementById('editOpenedDate').value = selectedBatch.openedDate ?? '';
    document.getElementById('editOpenedQuantity').value = selectedBatch.openedQuantity ?? '';
    document.getElementById('editBatchStatus').textContent = '';
    document.getElementById('editBatchFields').disabled = false;
    document.getElementById('editBatchContainer').hidden = false;
}

function closeBatchEditor() {
    selectedBatch = null;
    document.getElementById('editBatchContainer').hidden = true;
    document.getElementById('editBatchForm').reset();
}

async function saveBatchChanges(event) {
    event.preventDefault();
    if (!selectedBatch) return;
    const form = document.getElementById('editBatchForm');
    const fields = document.getElementById('editBatchFields');
    if (fields.disabled || !form.reportValidity()) return;

    const status = document.getElementById('editBatchStatus');
    const openedQtyRaw = document.getElementById('editOpenedQuantity').value;
    const edited = {
        ingredientName: document.getElementById('editIngredient').value,
        storageID: Number(document.getElementById('editStorage').value),
        quantityAdded: Number(document.getElementById('editQuantityAdded').value),
        bestBeforeDate: document.getElementById('editBestBefore').value || null,
        openedDate: document.getElementById('editOpenedDate').value || null,
        openedQuantity: openedQtyRaw === '' ? null : Number(openedQtyRaw)
    };

    const changes = {};
    for (const key of Object.keys(edited)) {
        if (edited[key] !== selectedBatch[key]) {
            changes[key] = edited[key];
        }
    }

    if (Object.keys(changes).length === 0) {
        status.textContent = 'No changes to save.';
        return;
    }

    fields.disabled = true;
    status.textContent = 'Saving changes…';
    let saved = false;
    try {
        const response = await fetch(`/inventory/${selectedBatch.batchID}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(changes)
        });
        const result = await response.json();
        if (!response.ok) {
            status.textContent = result.error || 'Unable to update the batch.';
            return;
        }
        saved = true;
        status.textContent = 'Batch updated successfully.';
        closeBatchEditor();
        await fetchAndDisplayInventory();
    } catch (error) {
        status.textContent = 'Could not confirm the update. Refresh inventory before retrying.';
    } finally {
        if (!saved) {
            fields.disabled = false;
        }
    }
}

/*
 * These functions below are for various webpage functionalities. 
 * Each function serves to process data on the frontend:
 *      - Before sending requests to the backend.
 *      - After receiving responses from the backend.
 * 
 * To tailor them to your specific needs,
 * adjust or expand these functions to match both your 
 *   backend endpoints 
 * and 
 *   HTML structure.
 * 
 */


// This function checks the database connection and updates its status on the frontend.
async function checkDbConnection() {
    const statusElem = document.getElementById('dbStatus');
    const loadingGifElem = document.getElementById('loadingGif');

    const response = await fetch('/check-db-connection', {
        method: "GET"
    });

    // Hide the loading GIF once the response is received.
    loadingGifElem.style.display = 'none';
    // Display the statusElem's text in the placeholder.
    statusElem.style.display = 'inline';

    response.text()
    .then((text) => {
        statusElem.textContent = text;
    })
    .catch((error) => {
        statusElem.textContent = 'connection timed out';  // Adjust error handling if required.
    });
}

// Fetches data from the demotable and displays it.
async function fetchAndDisplayUsers() {
    const tableElement = document.getElementById('demotable');
    const tableBody = tableElement.querySelector('tbody');

    const response = await fetch('/demotable', {
        method: 'GET'
    });

    const responseData = await response.json();
    const demotableContent = responseData.data;

    // Always clear old, already fetched data before new fetching process.
    if (tableBody) {
        tableBody.innerHTML = '';
    }

    demotableContent.forEach(user => {
        const row = tableBody.insertRow();
        user.forEach((field, index) => {
            const cell = row.insertCell(index);
            cell.textContent = field;
        });
    });
}

// This function resets or initializes the demotable.
async function resetDemotable() {
    const response = await fetch("/initiate-demotable", {
        method: 'POST'
    });
    const responseData = await response.json();

    if (responseData.success) {
        const messageElement = document.getElementById('resetResultMsg');
        messageElement.textContent = "demotable initiated successfully!";
        fetchTableData();
    } else {
        alert("Error initiating table!");
    }
}

// Inserts new records into the demotable.
async function insertDemotable(event) {
    event.preventDefault();

    const idValue = document.getElementById('insertId').value;
    const nameValue = document.getElementById('insertName').value;

    const response = await fetch('/insert-demotable', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            id: idValue,
            name: nameValue
        })
    });

    const responseData = await response.json();
    const messageElement = document.getElementById('insertResultMsg');

    if (responseData.success) {
        messageElement.textContent = "Data inserted successfully!";
        fetchTableData();
    } else {
        messageElement.textContent = "Error inserting data!";
    }
}

// Updates names in the demotable.
async function updateNameDemotable(event) {
    event.preventDefault();

    const oldNameValue = document.getElementById('updateOldName').value;
    const newNameValue = document.getElementById('updateNewName').value;

    const response = await fetch('/update-name-demotable', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            oldName: oldNameValue,
            newName: newNameValue
        })
    });

    const responseData = await response.json();
    const messageElement = document.getElementById('updateNameResultMsg');

    if (responseData.success) {
        messageElement.textContent = "Name updated successfully!";
        fetchTableData();
    } else {
        messageElement.textContent = "Error updating name!";
    }
}

// Counts rows in the demotable.
// Modify the function accordingly if using different aggregate functions or procedures.
async function countDemotable() {
    const response = await fetch("/count-demotable", {
        method: 'GET'
    });

    const responseData = await response.json();
    const messageElement = document.getElementById('countResultMsg');

    if (responseData.success) {
        const tupleCount = responseData.count;
        messageElement.textContent = `The number of tuples in demotable: ${tupleCount}`;
    } else {
        alert("Error in count demotable!");
    }
}


// ---------------------------------------------------------------
// Waste & Analytics (Jefferson)

async function showReport(name, url, fields) {
    const table = document.getElementById(name + 'Table');
    const body = table.querySelector('tbody');
    const status = document.getElementById(name + 'Status');

    status.textContent = 'Loading…';
    table.hidden = true;

    try {
        const response = await fetch(url);
        const result = await response.json();

        if (!response.ok) {
            status.textContent = result.error;
            return;
        }

        body.replaceChildren();
        for (const item of result.data) {
            const row = body.insertRow();
            for (const field of fields) {
                row.insertCell().textContent = item[field] ?? '—';
            }
        }

        table.hidden = result.data.length === 0;
        status.textContent = result.data.length === 0
            ? 'No results found.'
            : `Results found: ${result.data.length}`;
    } catch (error) {
        status.textContent = 'Unable to load the report. Please try again.';
        console.error('Failed to load report:', error);
    }
}

document.getElementById('categoryButton').addEventListener('click', () => {
    showReport('category', '/waste/categories', ['category', 'unit', 'times', 'total']);
});

document.getElementById('repeatForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const min = document.getElementById('repeatMin').value;
    showReport('repeat', '/waste/repeats?min=' + encodeURIComponent(min), ['name', 'times', 'lastDate']);
});

document.getElementById('reasonButton').addEventListener('click', () => {
    showReport('reason', '/waste/reasons', ['reason', 'times']);
});


// ---------------------------------------------------------------
// Initializes the webpage functionalities.
// Add or remove event listeners based on the desired functionalities.
window.onload = function() {
    loadBatchOptions();
    document.getElementById('addBatchForm').addEventListener('submit', addBatch);
    document.getElementById('reloadBatchOptions').addEventListener('click', loadBatchOptions);
    fetchAndDisplayInventory();
    addFilterConditionRow();
    document.getElementById('addFilterCondition').addEventListener('click', addFilterConditionRow);
    document.getElementById('filterInventoryForm').addEventListener('submit', applyInventoryFilter);
    document.getElementById('clearFilter').addEventListener('click', clearInventoryFilter);
    document.getElementById('refreshInventory').addEventListener('click', fetchAndDisplayInventory);
    document.getElementById('editBatchForm').addEventListener('submit', saveBatchChanges);
    document.getElementById('cancelEditBatch').addEventListener('click', () => {
        closeBatchEditor();
        document.getElementById('editBatchStatus').textContent = '';
    });
    checkDbConnection();
    fetchTableData();
    document.getElementById("resetDemotable").addEventListener("click", resetDemotable);
    document.getElementById("insertDemotable").addEventListener("submit", insertDemotable);
    document.getElementById("updataNameDemotable").addEventListener("submit", updateNameDemotable);
    document.getElementById("countDemotable").addEventListener("click", countDemotable);
};

// General function to refresh the displayed table data. 
// You can invoke this after any table-modifying operation to keep consistency.
function fetchTableData() {
    fetchAndDisplayUsers();
}
