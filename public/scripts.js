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

        const fields = ['batchID', 'ingredientName', 'remainingQuantity',
            'baseUnit', 'locationName', 'bestBeforeDate'];
        for (const batch of payload.data) {
            const row = body.insertRow();
            for (const field of fields) {
                // textContent safely displays database values without interpreting HTML.
                row.insertCell().textContent = batch[field] ?? '—';
            }
        }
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

let recipesRequest = 0;

// Load recipes from the backend and display one recipe per row.
async function fetchAndDisplayRecipes() {
    const request = ++recipesRequest;
    const ingredient = document.getElementById('recipeIngredient').value;
    const fields = Array.from(document.querySelectorAll('input[name="recipeColumn"]:checked'), input => input.value);
    const projected = fields.length !== 4;
    const table = document.getElementById('recipesTable');
    const body = document.getElementById('recipesBody');
    const status = document.getElementById('recipesStatus');
    const refresh = document.getElementById('refreshRecipes');

    refresh.disabled = true;
    table.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading recipes…';
    body.replaceChildren();
    table.querySelectorAll('th[data-column]').forEach(th => { th.hidden = !fields.includes(th.dataset.column); });
    table.querySelectorAll('.recipeAction').forEach(th => { th.hidden = projected; });

    try {
        if (fields.length === 0) {
            status.textContent = 'Select at least one recipe column.';
            return;
        }
        let url = ingredient ? `/recipes/by-ingredient?ingredient=${encodeURIComponent(ingredient)}` : '/recipes';
        if (projected) {
            url = `/recipes/projection?columns=${fields.join(',')}` + (ingredient ? `&ingredient=${encodeURIComponent(ingredient)}` : '');
        }
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error('Recipes request failed.');
        }
        const payload = await response.json();
        if (!Array.isArray(payload.data)) {
            throw new Error('Invalid recipes response.');
        }

        if (request !== recipesRequest) return;
        if (!ingredient && !projected) {
            const recipeSelect = document.getElementById('preparedRecipeId');
            const divisionRecipes = document.getElementById('divisionRecipes');
            const selectedIDs = Array.from(divisionRecipes.querySelectorAll('input:checked'), input => input.value);
            divisionRecipes.replaceChildren();
            const selectedRecipe = recipeSelect.value;
            recipeSelect.replaceChildren();
            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.textContent = 'Select a recipe';
            recipeSelect.appendChild(placeholder);
            for (const recipe of payload.data) {
                const option = document.createElement('option');
                option.value = String(recipe.recipeID);
                option.textContent = `${recipe.recipeID}: ${recipe.title ?? 'Untitled recipe'}`;
                recipeSelect.appendChild(option);
                const label = document.createElement('label');
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.name = 'divisionRecipe';
                checkbox.value = String(recipe.recipeID);
                checkbox.checked = selectedIDs.includes(checkbox.value);
                label.append(checkbox, ` ${recipe.title ?? recipe.recipeID} `);
                divisionRecipes.appendChild(label);
            }
            if (payload.data.length === 0) divisionRecipes.textContent = 'No recipes available.';
            recipeSelect.value = selectedRecipe;
        }
        for (const recipe of payload.data) {
            const row = body.insertRow();
            for (const field of fields) {
                row.insertCell().textContent = recipe[field] ?? '—';
            }
            if (projected) continue;
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'View ingredients';
            button.addEventListener('click', () => fetchAndDisplayRecipeIngredients(recipe));
            row.insertCell().appendChild(button);
            const stepsButton = document.createElement('button');
            stepsButton.type = 'button';
            stepsButton.textContent = 'View steps';
            stepsButton.addEventListener('click', () => fetchAndDisplayRecipeSteps(recipe));
            row.insertCell().appendChild(stepsButton);
            const toolsButton = document.createElement('button');
            toolsButton.type = 'button';
            toolsButton.textContent = 'View tools';
            toolsButton.addEventListener('click', () => fetchAndDisplayRecipeTools(recipe));
            row.insertCell().appendChild(toolsButton);
            const deleteButton = document.createElement('button');
            deleteButton.type = 'button';
            deleteButton.textContent = 'Delete recipe';
            deleteButton.addEventListener('click', () => deleteRecipe(recipe, deleteButton));
            row.insertCell().appendChild(deleteButton);
        }
        status.textContent = payload.data.length === 0
            ? 'No recipes found.'
            : `${payload.data.length} ${payload.data.length === 1 ? 'recipe' : 'recipes'} loaded.`;
        if (projected) status.textContent += ' Select all columns to use recipe actions.';
    } catch (error) {
        if (request !== recipesRequest) return;
        body.replaceChildren();
        status.textContent = 'Unable to load recipes. Please try Refresh recipes again.';
        console.error('Failed to load recipes:', error);
    } finally {
        if (request === recipesRequest) {
            document.getElementById('recipeColumns').disabled = false;
            refresh.disabled = false;
            table.setAttribute('aria-busy', 'false');
        }
    }
}

async function loadRecipeIngredientOptions() {
    const select = document.getElementById('recipeIngredient');
    const status = document.getElementById('ingredientOptionsStatus');
    select.disabled = true;
    try {
        const response = await fetch('/ingredients');
        if (!response.ok) throw new Error('Unable to load ingredients.');
        const result = await response.json();
        if (!Array.isArray(result.data)) throw new Error('Invalid ingredients response.');
        select.replaceChildren();
        select.add(new Option('All recipes', ''));
        for (const ingredient of result.data) {
            select.add(new Option(ingredient.ingredientName, ingredient.ingredientName));
        }
        select.disabled = false;
        status.textContent = '';
    } catch (error) {
        status.textContent = 'Unable to load ingredients. Refresh recipes to try again.';
    }
}

let recipeDeletionInProgress = false;

async function deleteRecipe(recipe, button) {
    if (recipeDeletionInProgress) return;
    const confirmed = window.confirm(
        `Delete recipe ${recipe.recipeID}: ${recipe.title ?? 'Untitled recipe'}?\n\n` +
        'This also removes its steps, ingredient requirements, tool links, and prepared-recipe entries in cooking sessions. This cannot be undone.'
    );
    if (!confirmed) return;

    const status = document.getElementById('recipeDeleteStatus');
    recipeDeletionInProgress = true;
    button.disabled = true;
    status.textContent = 'Deleting recipe…';
    try {
        const response = await fetch(`/recipes/${encodeURIComponent(recipe.recipeID)}`, { method: 'DELETE' });
        const result = await response.json();
        if (!response.ok) {
            status.textContent = result.error || 'Unable to delete recipe. Please try again.';
            return;
        }
        recipeIngredientsRequest++;
        recipeStepsRequest++;
        recipeToolsRequest++;
        for (const name of ['Ingredients', 'Steps', 'Tools']) {
            document.getElementById(`recipe${name}Body`).replaceChildren();
            document.getElementById(`recipe${name}Table`).setAttribute('aria-busy', 'false');
            document.getElementById(`recipe${name}Heading`).textContent = `Recipe ${name.toLowerCase()}`;
            document.getElementById(`recipe${name}Status`).textContent = `Select View ${name.toLowerCase()} for a recipe.`;
        }
        status.textContent = `Recipe ${recipe.recipeID} deleted successfully.`;
        document.getElementById('recipeIngredient').value = '';
        await fetchAndDisplayRecipes();
        if (selectedCookingSessionID !== null) await fetchAndDisplaySessionRecipes();
    } catch (error) {
        status.textContent = 'Unable to confirm the deletion. Refresh recipes before trying again.';
        console.error('Failed to delete recipe:', error);
    } finally {
        recipeDeletionInProgress = false;
        button.disabled = false;
    }
}

let recipeIngredientsRequest = 0;

async function fetchAndDisplayRecipeIngredients(recipe) {
    const request = ++recipeIngredientsRequest;
    const table = document.getElementById('recipeIngredientsTable');
    const body = document.getElementById('recipeIngredientsBody');
    const status = document.getElementById('recipeIngredientsStatus');
    const heading = document.getElementById('recipeIngredientsHeading');

    heading.textContent = `Ingredients for ${recipe.title ?? recipe.recipeID}`;
    body.replaceChildren();
    table.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading ingredients…';

    try {
        const response = await fetch(`/recipes/${encodeURIComponent(recipe.recipeID)}/ingredients`);
        if (!response.ok) {
            throw new Error('Recipe ingredients request failed.');
        }
        const payload = await response.json();
        if (!Array.isArray(payload.data)) {
            throw new Error('Invalid recipe ingredients response.');
        }
        if (request !== recipeIngredientsRequest) return;

        for (const ingredient of payload.data) {
            const row = body.insertRow();
            for (const field of ['ingredientName', 'quantityRequired', 'baseUnit']) {
                row.insertCell().textContent = ingredient[field] ?? '—';
            }
        }
        status.textContent = payload.data.length === 0
            ? 'No ingredients recorded for this recipe.'
            : `Quantities are for the recipe's base servings (${recipe.baseServings ?? '—'}).`;
    } catch (error) {
        if (request !== recipeIngredientsRequest) return;
        body.replaceChildren();
        status.textContent = 'Unable to load ingredients. Please click View ingredients to try again.';
        console.error('Failed to load recipe ingredients:', error);
    } finally {
        if (request === recipeIngredientsRequest) {
            table.setAttribute('aria-busy', 'false');
        }
    }
}

let recipeStepsRequest = 0;

async function fetchAndDisplayRecipeSteps(recipe) {
    const request = ++recipeStepsRequest;
    const table = document.getElementById('recipeStepsTable');
    const body = document.getElementById('recipeStepsBody');
    const status = document.getElementById('recipeStepsStatus');
    const heading = document.getElementById('recipeStepsHeading');

    heading.textContent = `Steps for ${recipe.title ?? recipe.recipeID}`;
    body.replaceChildren();
    table.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading steps…';

    try {
        const response = await fetch(`/recipes/${encodeURIComponent(recipe.recipeID)}/steps`);
        if (!response.ok) {
            throw new Error('Recipe steps request failed.');
        }
        const payload = await response.json();
        if (!Array.isArray(payload.data)) {
            throw new Error('Invalid recipe steps response.');
        }
        if (request !== recipeStepsRequest) return;

        for (const step of payload.data) {
            const row = body.insertRow();
            for (const field of ['stepNumber', 'instructionText', 'durationMinutes']) {
                row.insertCell().textContent = step[field] ?? '—';
            }
        }
        status.textContent = payload.data.length === 0
            ? 'No steps recorded for this recipe.'
            : `${payload.data.length} ${payload.data.length === 1 ? 'step' : 'steps'} loaded.`;
    } catch (error) {
        if (request !== recipeStepsRequest) return;
        body.replaceChildren();
        status.textContent = 'Unable to load steps. Please click View steps to try again.';
        console.error('Failed to load recipe steps:', error);
    } finally {
        if (request === recipeStepsRequest) {
            table.setAttribute('aria-busy', 'false');
        }
    }
}

let recipeToolsRequest = 0;

async function fetchAndDisplayRecipeTools(recipe) {
    const request = ++recipeToolsRequest;
    const table = document.getElementById('recipeToolsTable');
    const body = document.getElementById('recipeToolsBody');
    const status = document.getElementById('recipeToolsStatus');
    const heading = document.getElementById('recipeToolsHeading');

    heading.textContent = `Tools for ${recipe.title ?? recipe.recipeID}`;
    body.replaceChildren();
    table.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading tools…';

    try {
        const response = await fetch(`/recipes/${encodeURIComponent(recipe.recipeID)}/tools`);
        if (!response.ok) {
            throw new Error('Recipe tools request failed.');
        }
        const payload = await response.json();
        if (!Array.isArray(payload.data)) {
            throw new Error('Invalid recipe tools response.');
        }
        if (request !== recipeToolsRequest) return;

        for (const tool of payload.data) {
            const row = body.insertRow();
            for (const field of ['toolID', 'toolName', 'description']) {
                row.insertCell().textContent = tool[field] ?? '—';
            }
        }
        status.textContent = payload.data.length === 0
            ? 'No tools recorded for this recipe.'
            : `${payload.data.length} ${payload.data.length === 1 ? 'tool' : 'tools'} loaded.`;
    } catch (error) {
        if (request !== recipeToolsRequest) return;
        body.replaceChildren();
        status.textContent = 'Unable to load tools. Please click View tools to try again.';
        console.error('Failed to load recipe tools:', error);
    } finally {
        if (request === recipeToolsRequest) {
            table.setAttribute('aria-busy', 'false');
        }
    }
}

async function fetchAndDisplayCookingSessions() {
    const table = document.getElementById('cookingSessionsTable');
    const body = document.getElementById('cookingSessionsBody');
    const status = document.getElementById('cookingSessionsStatus');
    const refresh = document.getElementById('refreshCookingSessions');

    refresh.disabled = true;
    table.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading cooking sessions…';
    body.replaceChildren();

    try {
        const response = await fetch('/cooking-sessions');
        if (!response.ok) {
            throw new Error('Cooking sessions request failed.');
        }
        const payload = await response.json();
        if (!Array.isArray(payload.data)) {
            throw new Error('Invalid cooking sessions response.');
        }

        for (const session of payload.data) {
            const row = body.insertRow();
            for (const field of ['sessionID', 'cookedAt', 'email', 'notes']) {
                row.insertCell().textContent = session[field] ?? '—';
            }
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'View / add recipes';
            button.addEventListener('click', () => selectCookingSession(session.sessionID));
            row.insertCell().appendChild(button);
        }
        status.textContent = payload.data.length === 0
            ? 'No cooking sessions found.'
            : `${payload.data.length} cooking ${payload.data.length === 1 ? 'session' : 'sessions'} loaded.`;
    } catch (error) {
        body.replaceChildren();
        status.textContent = 'Unable to load cooking sessions. Please try Refresh cooking sessions again.';
        console.error('Failed to load cooking sessions:', error);
    } finally {
        refresh.disabled = false;
        table.setAttribute('aria-busy', 'false');
    }
}

async function submitCookingSession(event) {
    event.preventDefault();
    const form = document.getElementById('createCookingSession');
    const save = document.getElementById('saveCookingSession');
    const status = document.getElementById('createCookingSessionStatus');
    if (save.disabled || !form.reportValidity()) return;

    save.disabled = true;
    status.textContent = 'Saving cooking session…';
    try {
        const response = await fetch('/cooking-sessions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sessionID: Number(document.getElementById('sessionId').value),
                cookedAt: document.getElementById('sessionCookedAt').value.replace(' ', 'T'),
                email: document.getElementById('sessionEmail').value.trim(),
                notes: document.getElementById('sessionNotes').value
            })
        });
        const result = await response.json();
        if (!response.ok) {
            status.textContent = result.error || 'Unable to save cooking session. Please try again.';
            return;
        }
        form.reset();
        status.textContent = 'Cooking session saved successfully.';
        await fetchAndDisplayCookingSessions();
    } catch (error) {
        status.textContent = 'Unable to confirm the save. Refresh cooking history before trying again.';
        console.error('Failed to save cooking session:', error);
    } finally {
        save.disabled = false;
    }
}

let selectedCookingSessionID = null;
let sessionRecipesRequest = 0;

function selectCookingSession(sessionID) {
    selectedCookingSessionID = sessionID;
    document.getElementById('sessionRecipesPanel').hidden = false;
    document.getElementById('sessionRecipesHeading').textContent = `Prepared recipes for session ${sessionID}`;
    document.getElementById('addSessionRecipe').reset();
    document.getElementById('addSessionRecipeStatus').textContent = '';
    return fetchAndDisplaySessionRecipes();
}

async function fetchAndDisplaySessionRecipes() {
    if (selectedCookingSessionID === null) return;
    const request = ++sessionRecipesRequest;
    const body = document.getElementById('sessionRecipesBody');
    const table = document.getElementById('sessionRecipesTable');
    const status = document.getElementById('sessionRecipesStatus');
    body.replaceChildren();
    table.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading prepared recipes…';
    try {
        const response = await fetch(`/cooking-sessions/${encodeURIComponent(selectedCookingSessionID)}/recipes`);
        if (!response.ok) throw new Error('Session recipes request failed.');
        const payload = await response.json();
        if (!Array.isArray(payload.data)) throw new Error('Invalid session recipes response.');
        if (request !== sessionRecipesRequest) return;
        for (const recipe of payload.data) {
            const row = body.insertRow();
            for (const field of ['recipeID', 'title', 'servingsPrepared']) {
                row.insertCell().textContent = recipe[field] ?? '—';
            }
        }
        status.textContent = payload.data.length === 0
            ? 'No recipes recorded for this session.'
            : `${payload.data.length} prepared ${payload.data.length === 1 ? 'recipe' : 'recipes'} loaded.`;
    } catch (error) {
        if (request !== sessionRecipesRequest) return;
        body.replaceChildren();
        status.textContent = 'Unable to load prepared recipes. Please try Refresh prepared recipes again.';
        console.error('Failed to load session recipes:', error);
    } finally {
        if (request === sessionRecipesRequest) table.setAttribute('aria-busy', 'false');
    }
}

async function submitSessionRecipe(event) {
    event.preventDefault();
    const form = document.getElementById('addSessionRecipe');
    const save = document.getElementById('saveSessionRecipe');
    const status = document.getElementById('addSessionRecipeStatus');
    if (selectedCookingSessionID === null || save.disabled || !form.reportValidity()) return;
    const sessionID = selectedCookingSessionID;
    save.disabled = true;
    status.textContent = 'Saving prepared recipe…';
    try {
        const response = await fetch(`/cooking-sessions/${encodeURIComponent(sessionID)}/recipes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                recipeID: Number(document.getElementById('preparedRecipeId').value),
                servingsPrepared: Number(document.getElementById('preparedServings').value)
            })
        });
        const result = await response.json();
        if (sessionID !== selectedCookingSessionID) return;
        if (!response.ok) {
            status.textContent = result.error || 'Unable to save the prepared recipe.';
            return;
        }
        form.reset();
        status.textContent = 'Prepared recipe saved successfully.';
        await fetchAndDisplaySessionRecipes();
    } catch (error) {
        if (sessionID !== selectedCookingSessionID) return;
        status.textContent = 'Unable to confirm the save. Refresh prepared recipes before trying again.';
        console.error('Failed to save session recipe:', error);
    } finally {
        save.disabled = false;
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
    document.getElementById('selectedRecipesUsersButton').addEventListener('click', () => {
        const ids = Array.from(document.querySelectorAll('input[name="divisionRecipe"]:checked'), input => input.value);
        if (ids.length === 0) {
            document.getElementById('selectedRecipesUsersTable').hidden = true;
            document.getElementById('selectedRecipesUsersStatus').textContent = 'Select at least one recipe.';
            return;
        }
        return showReport('selectedRecipesUsers', '/users/cooked-selected-recipes?recipeIDs=' + encodeURIComponent(ids.join(',')), ['email', 'displayName']);
    });
    document.querySelectorAll('input[name="recipeColumn"]').forEach(input => input.addEventListener('change', fetchAndDisplayRecipes));
    document.getElementById('recipeIngredient').addEventListener('change', fetchAndDisplayRecipes);
    document.getElementById('addSessionRecipe').addEventListener('submit', submitSessionRecipe);
    document.getElementById('refreshSessionRecipes').addEventListener('click', fetchAndDisplaySessionRecipes);
    document.getElementById('createCookingSession').addEventListener('submit', submitCookingSession);
    fetchAndDisplayCookingSessions();
    document.getElementById('refreshCookingSessions').addEventListener('click', fetchAndDisplayCookingSessions);
    fetchAndDisplayRecipes().then(loadRecipeIngredientOptions);
    document.getElementById('refreshRecipes').addEventListener('click', () => {
        document.getElementById('recipeIngredient').value = '';
        loadRecipeIngredientOptions();
        fetchAndDisplayRecipes();
    });
    fetchAndDisplayInventory();
    document.getElementById('refreshInventory').addEventListener('click', fetchAndDisplayInventory);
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
