# CPSC 304 Project Cover Page

University of British Columbia, Department of Computer Science

Milestone #: 4
Date: Friday November 27 2026
Group Number: 66

| Name | Student Number | CS Alias | Preferred E-mail |
|---|---|---|---|
| Giovittorio Orgoglio Bernie | 79537486 | n1s5s | giovittoriogio@gmail.com |
| Jefferson Abraham Dermawan | 75285833 | w6z4b | jeffersonabrahamdermawan@gmail.com |
| Yunfeng Bu | 70556543 | e1l0o | buyunfeng888@gmail.com |

By typing our names and student numbers in the above table, we certify that the work in the attached assignment was performed solely by those whose names and student IDs are included above.

In addition, we indicate that we are fully aware of the rules and consequences of plagiarism, as set forth by the Department of Computer Science and the University of British Columbia.

Repository: https://github.students.cs.ubc.ca/CPSC304-2026W-T1/team_66

## Project description

Our project is a cooking inventory and food waste reduction web application built with HTML, JavaScript, Node.js (Express) and an Oracle database. A user can view, search, add and edit ingredient batches; browse recipes with their ingredients, steps and tools, find recipes that use a chosen ingredient, and delete recipes; record cooking sessions and the recipes prepared in them, and find the sessions that prepared all of a set of recipes; choose which columns of a table to view; and see reports on the food they have thrown out.

The application connects a graphical interface to Oracle and implements the ten required query types. There is no sign-in: the current user is set in the code. Waste events and ingredient consumption cannot yet be recorded in the interface, so that data comes from the setup script.

## Schema changes

The 15 tables, with their attributes, data types, keys and CHECK constraints, match the schema from Milestone 2 with one change. The recipeID foreign keys in Requires, Uses and Prepares now use ON DELETE CASCADE, as RecipeStep already did. Without this, Oracle would block deleting a recipe that has related rows, and our delete query needs a cascade.

The setup script now drops the tables before creating them so that it can be run again. We also added 26 waste events and 3 ingredient batches, and lowered the remaining quantities of batches 1-5 to match.

The database does not enforce some rules noted in Milestone 2, which would need assertions or triggers: each storage location being exactly one of cold or ambient storage; remaining quantity equalling the quantity added minus the quantity used and discarded; and a cooking session using only batches owned by its user. The application checks that a batch is placed in the current user's storage location, and recalculates the remaining quantity when a batch's added quantity is edited.

## SQL queries

### Query 1: Insert

- SQL: `appService.js` lines 223-260
- Route: `appController.js` lines 101-108
- GUI: `public/scripts.js` lines 68-105

```sql
SELECT storageID FROM StorageLocation WHERE storageID = :storageID AND email = :email;

INSERT INTO IngredientBatch
     (batchID, quantityAdded, bestBeforeDate, remainingQuantity, ingredientName, storageID)
  VALUES (:batchID, :quantityAdded, TO_DATE(:bestBeforeDate, 'FXYYYY-MM-DD'),
          :quantityAdded, :ingredientName, :storageID);
```

Adds an ingredient batch for the current user. The storage location is checked first; a missing ingredient or a duplicate batch ID is rejected with a message.

### Query 2: Update

- SQL: `appService.js` lines 262-400
- Route: `appController.js` lines 110-122
- GUI: `public/scripts.js` lines 391-446

```sql
UPDATE IngredientBatch SET ${setClauses.join(', ')} WHERE batchID = :batchID;
```

Updates any of a chosen batch's editable non-key fields, including the ingredient and storage location foreign keys. Only the fields being changed appear in SET.

Oracle does not support ON UPDATE CASCADE. We know that foreign keys referring to an updated value would need to be updated.

### Query 3: Delete

- SQL: `appService.js` lines 513-523
- Route: `appController.js` lines 168-186
- GUI: `public/scripts.js` lines 644-683

```sql
DELETE FROM Recipe WHERE recipeID = :recipeID;
```

Deletes a chosen recipe. ON DELETE CASCADE also removes its rows in RecipeStep, Requires, Uses and Prepares.

### Query 4: Selection

- SQL: `appService.js` lines 95-184
- Allowed fields and operators: `appService.js` lines 84-93
- Route: `appController.js` lines 335-343
- GUI: `public/scripts.js` lines 303-349

```sql
SELECT b.batchID AS "batchID",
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
  ORDER BY b.bestBeforeDate NULLS LAST, b.batchID;
```

Searches the current user's inventory using the user's conditions, joined with AND or OR. ${filterSql} is built from allowed fields and operators, with values passed as bind variables.

### Query 5: Projection

- SQL: `appService.js` lines 444-491
- Route: `appController.js` lines 148-166
- GUI: `public/scripts.js` lines 594-619

```sql
SELECT t.table_name AS "tableName", c.column_name AS "columnName",
         c.data_type AS "dataType"
  FROM user_tables t JOIN user_tab_columns c ON c.table_name = t.table_name
  ORDER BY t.table_name, c.column_id;

SELECT ${fields.join(', ')} FROM ${quote(table)} t${scope ? ` WHERE ${scope}` : ''};
```

Shows only the columns the user selects from a chosen table. Table and column names are checked against the database's own list before use. For tables with an owner, ${scope} limits the rows to the current user.

### Query 6: Join

- SQL: `appService.js` lines 427-442
- Route: `appController.js` lines 134-146
- GUI: `public/scripts.js` lines 451-545

```sql
SELECT r.recipeID AS "recipeID", r.title AS "title",
         r.baseServings AS "baseServings", r.preparationMinutes AS "preparationMinutes"
  FROM Recipe r
  JOIN Requires q ON q.recipeID = r.recipeID
  WHERE q.ingredientName = :ingredientName
  ORDER BY r.recipeID;
```

Joins Recipe and Requires to list the recipes that need an ingredient chosen by the user.

### Query 7: Aggregation with GROUP BY

- SQL: `appService.js` lines 716-732
- Route: `appController.js` lines 359-361
- GUI: `public/scripts.js` lines 1062-1064

```sql
SELECT i.category AS "category",
        i.baseUnit AS "unit",
        COUNT(*) AS "times",
        SUM(w.quantityDiscarded) AS "total"
 FROM WasteEvent w
 JOIN IngredientBatch b ON b.batchID = w.batchID
 JOIN StorageLocation s ON s.storageID = b.storageID
 JOIN Ingredient i ON i.ingredientName = b.ingredientName
 WHERE s.email = :email
 GROUP BY i.category, i.baseUnit
 ORDER BY SUM(w.quantityDiscarded) DESC, i.category;
```

For the current user's storage locations, shows how many times food was thrown out and the total quantity wasted per ingredient category and unit.

### Query 8: Aggregation with HAVING

- SQL: `appService.js` lines 734-749
- Route: `appController.js` lines 363-371
- GUI: `public/scripts.js` lines 1066-1070

```sql
SELECT b.ingredientName AS "name",
        COUNT(*) AS "times",
        TO_CHAR(MAX(w.discardedDate), 'YYYY-MM-DD') AS "lastDate"
 FROM WasteEvent w
 JOIN IngredientBatch b ON b.batchID = w.batchID
 JOIN StorageLocation s ON s.storageID = b.storageID
 WHERE s.email = :email
 GROUP BY b.ingredientName
 HAVING COUNT(*) >= :minTimes
 ORDER BY COUNT(*) DESC, b.ingredientName;
```

Lists the current user's ingredients thrown out at least a chosen number of times, with the date each was last wasted.

### Query 9: Nested aggregation with GROUP BY

- SQL: `appService.js` lines 751-770
- Route: `appController.js` lines 373-375
- GUI: `public/scripts.js` lines 1072-1074

```sql
SELECT w.reason AS "reason",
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
 ORDER BY COUNT(*) DESC, w.reason;
```

Lists the current user's waste reasons that occur more often than that user's average number of occurrences per reason.

### Query 10: Division

- SQL: `appService.js` lines 493-511
- Route: `appController.js` lines 233-240
- GUI: `public/scripts.js` lines 1084-1092

```sql
SELECT s.sessionID AS "sessionID",
         TO_CHAR(s.cookedAt, 'YYYY-MM-DD HH24:MI:SS') AS "cookedAt"
  FROM CookingSession s
  JOIN Prepares p ON p.sessionID = s.sessionID
  WHERE s.email = :email AND p.recipeID IN (${placeholders})
  GROUP BY s.sessionID, s.cookedAt
  HAVING COUNT(DISTINCT p.recipeID) = :recipeCount
  ORDER BY s.cookedAt DESC NULLS LAST, s.sessionID DESC;
```

Lists the current user's cooking sessions that prepared all of the selected recipes. It divides by counting matched recipes; ${placeholders} holds one bind variable per selected recipe.

## Contents of the tables

Rows read from our Oracle database with SELECT * on each table on November 27 2026, after loading setup.sql. One later test row in WasteEvent (ID 101) is not shown.

### User

| EMAIL | DISPLAYNAME | NOTIFICATIONLEADDAYS |
|---|---|---|
| byf@exmaple | Yunfeng Bu | 3 |
| gio@example | gio | 5 |
| jeff@example | jeff | 2 |
| jhx@example | Haoxi Jiang | 1 |
| shawn@example | Shawn | 7 |

### Ingredient

| INGREDIENTNAME | CATEGORY | BASEUNIT |
|---|---|---|
| Chicken Breast | Meat | g |
| Milk | Dairy | mL |
| Pasta | Grain | g |
| Rice | Grain | g |
| Tomato | Vegetable | g |

### StorageLocation

| STORAGEID | LOCATIONNAME | DESCRIPTION | EMAIL |
|---|---|---|---|
| 1 | Alice Fridge | Kitchen refrigerator | byf@exmaple |
| 2 | Bob Pantry | Dry food storage | gio@example |
| 3 | Charlie Fridge | Main refrigerator | jeff@example |
| 4 | Diana Pantry | Kitchen cupboard | shawn@example |
| 5 | Ethan Fridge | Mini refrigerator | jhx@example |
| 6 | Alice Freezer | Frozen food storage | byf@exmaple |
| 7 | Bob Freezer | Frozen ingredients | gio@example |
| 8 | Charlie Pantry | Dry storage | jeff@example |
| 9 | Diana Shelf | Kitchen shelf | shawn@example |
| 10 | Ethan Pantry | Food cupboard | jhx@example |

### IngredientBatch

| BATCHID | QUANTITYADDED | BESTBEFOREDATE | OPENEDDATE | OPENEDQUANTITY | REMAININGQUANTITY | INGREDIENTNAME | STORAGEID |
|---|---|---|---|---|---|---|---|
| 1 | 1000 | 2026-11-01 | 2026-10-20 | 1000 | 550 | Chicken Breast | 1 |
| 2 | 2000 | 2027-04-01 | 2026-10-19 | 2000 | 1160 | Rice | 2 |
| 3 | 500 | 2026-10-30 | 2026-10-21 | 500 | 255 | Tomato | 3 |
| 4 | 1200 | 2027-06-01 | 2026-10-18 | 1200 | 680 | Pasta | 4 |
| 5 | 800 | 2026-10-29 | 2026-10-22 | 800 | 445 | Milk | 5 |
| 6 | 900 | 2026-11-20 | 2026-11-05 | 900 | 725 | Chicken Breast | 7 |
| 7 | 600 | 2026-11-14 | 2026-11-04 | 600 | 495 | Tomato | 2 |
| 8 | 1000 | 2026-11-12 | 2026-11-03 | 1000 | 820 | Milk | 7 |

### ColdStorage

| STORAGEID | TARGETTEMP | COOLINGMODE |
|---|---|---|
| 1 | 4 | Refrigeration |
| 3 | 3 | Refrigeration |
| 5 | 4 | Refrigeration |
| 6 | -18 | Freezing |
| 7 | -18 | Freezing |

### AmbientStorage

| STORAGEID | LIGHTEXPOSURE | HUMIDITYCATEGORY |
|---|---|---|
| 2 | Low | Dry |
| 4 | Medium | Dry |
| 8 | Low | Dry |
| 9 | Medium | Normal |
| 10 | Low | Dry |

### WasteEvent

| WASTEEVENTID | QUANTITYDISCARDED | DISCARDEDDATE | REASON | BATCHID |
|---|---|---|---|---|
| 1 | 50 | 2026-10-22 | Spoiled | 1 |
| 2 | 100 | 2026-10-23 | Excess food | 2 |
| 3 | 20 | 2026-10-23 | Damaged | 3 |
| 4 | 70 | 2026-10-24 | Contaminated | 4 |
| 5 | 30 | 2026-10-24 | Spoiled | 5 |
| 6 | 25 | 2026-10-25 | Excess food | 1 |
| 7 | 40 | 2026-11-02 | Expired | 1 |
| 8 | 35 | 2026-11-03 | Expired | 1 |
| 9 | 60 | 2026-10-26 | Excess food | 2 |
| 10 | 45 | 2026-10-29 | Spoiled | 2 |
| 11 | 80 | 2026-11-04 | Excess food | 2 |
| 12 | 30 | 2026-11-10 | Contaminated | 2 |
| 13 | 25 | 2026-11-15 | Spoiled | 2 |
| 14 | 15 | 2026-10-27 | Spoiled | 3 |
| 15 | 40 | 2026-10-31 | Expired | 3 |
| 16 | 35 | 2026-11-01 | Expired | 3 |
| 17 | 25 | 2026-11-02 | Spoiled | 3 |
| 18 | 10 | 2026-11-03 | Damaged | 3 |
| 19 | 50 | 2026-11-08 | Spoiled | 4 |
| 20 | 60 | 2026-10-30 | Expired | 5 |
| 21 | 45 | 2026-10-31 | Expired | 5 |
| 22 | 20 | 2026-11-01 | Spoiled | 5 |
| 23 | 30 | 2026-11-09 | Spoiled | 7 |
| 24 | 40 | 2026-11-16 | Expired | 7 |
| 25 | 20 | 2026-11-17 | Expired | 7 |
| 26 | 15 | 2026-11-07 | Damaged | 7 |
| 27 | 50 | 2026-11-12 | Spoiled | 6 |
| 28 | 80 | 2026-11-21 | Expired | 6 |
| 29 | 45 | 2026-11-18 | Spoiled | 6 |
| 30 | 120 | 2026-11-13 | Expired | 8 |
| 31 | 60 | 2026-11-10 | Spoiled | 8 |

### Recipe

| RECIPEID | TITLE | BASESERVINGS | PREPARATIONMINUTES |
|---|---|---|---|
| 101 | Chicken Stir Fry | 2 | 30 |
| 102 | Steamed Rice | 4 | 25 |
| 103 | Tomato Soup | 2 | 40 |
| 104 | Boiled Pasta | 3 | 20 |
| 105 | Warm Milk | 1 | 5 |

### RecipeStep

| RECIPEID | STEPNUMBER | INSTRUCTIONTEXT | DURATIONMINUTES |
|---|---|---|---|
| 101 | 1 | Cut chicken into small pieces and cook thoroughly. | 20 |
| 102 | 1 | Wash rice and cook with water. | 25 |
| 103 | 1 | Chop tomatoes and simmer until soft. | 30 |
| 104 | 1 | Boil pasta in salted water. | 15 |
| 105 | 1 | Heat milk gently in a saucepan. | 5 |

### CookingTool

| TOOLID | TOOLNAME | DESCRIPTION |
|---|---|---|
| 1 | Frying Pan | Used for frying food |
| 2 | Rice Cooker | Electric rice cooker |
| 3 | Soup Pot | Large cooking pot |
| 4 | Saucepan | Small cooking pan |
| 5 | Stove | Kitchen heating appliance |

### CookingSession

| SESSIONID | COOKEDAT | NOTES | EMAIL |
|---|---|---|---|
| 201 | 2026-10-20 18:00 | Cooked dinner | byf@exmaple |
| 202 | 2026-10-19 12:00 | Prepared lunch | gio@example |
| 203 | 2026-10-21 19:00 | Made tomato soup | jeff@example |
| 204 | 2026-10-18 17:30 | Prepared pasta | shawn@example |
| 205 | 2026-10-22 08:00 | Prepared breakfast | jhx@example |

### Requires

| RECIPEID | INGREDIENTNAME | QUANTITYREQUIRED |
|---|---|---|
| 101 | Chicken Breast | 300 |
| 102 | Rice | 500 |
| 103 | Tomato | 100 |
| 104 | Pasta | 400 |
| 105 | Milk | 200 |

### Uses

| RECIPEID | TOOLID |
|---|---|
| 101 | 1 |
| 102 | 2 |
| 103 | 3 |
| 104 | 4 |
| 105 | 5 |

### Prepares

| RECIPEID | SESSIONID | SERVINGSPREPARED |
|---|---|---|
| 101 | 201 | 2 |
| 102 | 202 | 4 |
| 103 | 203 | 2 |
| 104 | 204 | 3 |
| 105 | 205 | 1 |

### Consumes

| BATCHID | SESSIONID | QUANTITYUSED |
|---|---|---|
| 1 | 201 | 300 |
| 2 | 202 | 500 |
| 3 | 203 | 100 |
| 4 | 204 | 400 |
| 5 | 205 | 200 |