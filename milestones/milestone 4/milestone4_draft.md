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

TODO (finish once all features are in): Our project is a cooking inventory and food waste reduction application built with HTML, JavaScript, Node.js and Oracle. [Describe what the finished application lets a user do.]

## Schema changes

TODO (check against the final setup.sql): The recipeID foreign keys in Requires, Uses and Prepares now use ON DELETE CASCADE (RecipeStep already did), so deleting a recipe also removes its related rows instead of being blocked. Sample data changed: 26 waste events and 3 ingredient batches were added, and the remaining quantities of batches 1-5 were lowered to match. [List any further table changes and why.]

## SQL queries

### Queries 1-6 and 10

TODO: each owner adds file names and line numbers.

### Query 7: Aggregation with GROUP BY

- SQL: `appService.js` lines 712-728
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

- SQL: `appService.js` lines 730-745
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

- SQL: `appService.js` lines 747-766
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

Line numbers were taken from a draft. Recheck them after the last code change.

## Screenshots of tables

TODO: add after running setup.sql in Oracle.

## AI tool use

Check the Canvas instructions for the required wording.

Yes. Jefferson used Claude Code (Anthropic) for queries 7-9, their routes and page section, the added WasteEvent rows, and drafts of README.txt and this document.

Prompts given: TODO paste them exactly as sent.

Other members: TODO state yes or no, with tools and prompts.
