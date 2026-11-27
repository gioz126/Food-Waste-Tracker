-- Drop old tables so the script can be run again.
-- On an empty schema these lines report "table or view does not exist", which is fine.
DROP TABLE Consumes CASCADE CONSTRAINTS;
DROP TABLE Prepares CASCADE CONSTRAINTS;
DROP TABLE Uses CASCADE CONSTRAINTS;
DROP TABLE Requires CASCADE CONSTRAINTS;
DROP TABLE CookingSession CASCADE CONSTRAINTS;
DROP TABLE CookingTool CASCADE CONSTRAINTS;
DROP TABLE RecipeStep CASCADE CONSTRAINTS;
DROP TABLE Recipe CASCADE CONSTRAINTS;
DROP TABLE WasteEvent CASCADE CONSTRAINTS;
DROP TABLE AmbientStorage CASCADE CONSTRAINTS;
DROP TABLE ColdStorage CASCADE CONSTRAINTS;
DROP TABLE IngredientBatch CASCADE CONSTRAINTS;
DROP TABLE StorageLocation CASCADE CONSTRAINTS;
DROP TABLE Ingredient CASCADE CONSTRAINTS;
DROP TABLE "User" CASCADE CONSTRAINTS;

-- 1. User
CREATE TABLE "User" (
    email VARCHAR2(254) PRIMARY KEY,
    displayName VARCHAR2(100) NOT NULL UNIQUE,
    notificationLeadDays INTEGER,
    CHECK (notificationLeadDays >= 0)
);

-- 2. Ingredient
CREATE TABLE Ingredient (
    ingredientName VARCHAR2(100) PRIMARY KEY,
    category VARCHAR2(50),
    baseUnit VARCHAR2(20)
);

-- 3. StorageLocation
CREATE TABLE StorageLocation (
    storageID INTEGER PRIMARY KEY,
    locationName VARCHAR2(100),
    description VARCHAR2(255),
    email VARCHAR2(254) NOT NULL,
    FOREIGN KEY (email) REFERENCES "User"(email)
);

-- 4. IngredientBatch
CREATE TABLE IngredientBatch (
    batchID INTEGER PRIMARY KEY,
    quantityAdded DECIMAL(12,3),
    bestBeforeDate DATE,
    openedDate DATE,
    openedQuantity DECIMAL(12,3),
    remainingQuantity DECIMAL(12,3),
    ingredientName VARCHAR2(100) NOT NULL,
    storageID INTEGER NOT NULL,
    FOREIGN KEY (ingredientName)
        REFERENCES Ingredient(ingredientName),
    FOREIGN KEY (storageID)
        REFERENCES StorageLocation(storageID),
    CHECK (quantityAdded > 0),
    CHECK (
        remainingQuantity >= 0
        AND remainingQuantity <= quantityAdded
    )
);

-- 5. ColdStorage
CREATE TABLE ColdStorage (
    storageID INTEGER PRIMARY KEY,
    targetTemp DECIMAL(5,2),
    coolingMode VARCHAR2(50),
    FOREIGN KEY (storageID)
        REFERENCES StorageLocation(storageID)
);

-- 6. AmbientStorage
CREATE TABLE AmbientStorage (
    storageID INTEGER PRIMARY KEY,
    lightExposure VARCHAR2(50),
    humidityCategory VARCHAR2(50),
    FOREIGN KEY (storageID)
        REFERENCES StorageLocation(storageID)
);

-- 7. WasteEvent
CREATE TABLE WasteEvent (
    wasteEventID INTEGER PRIMARY KEY,
    quantityDiscarded DECIMAL(12,3),
    discardedDate DATE,
    reason VARCHAR2(255),
    batchID INTEGER,
    FOREIGN KEY (batchID)
        REFERENCES IngredientBatch(batchID),
    CHECK (quantityDiscarded > 0)
);

-- 8. Recipe
CREATE TABLE Recipe (
    recipeID INTEGER PRIMARY KEY,
    title VARCHAR2(150),
    baseServings INTEGER,
    preparationMinutes INTEGER,
    CHECK (baseServings > 0),
    CHECK (preparationMinutes >= 0)
);

-- 9. RecipeStep
CREATE TABLE RecipeStep (
    recipeID INTEGER,
    stepNumber INTEGER,
    instructionText CLOB,
    durationMinutes INTEGER,
    PRIMARY KEY (recipeID, stepNumber),
    FOREIGN KEY (recipeID)
        REFERENCES Recipe(recipeID)
        ON DELETE CASCADE,
    CHECK (stepNumber > 0),
    CHECK (durationMinutes >= 0)
);

-- 10. CookingTool
CREATE TABLE CookingTool (
    toolID INTEGER PRIMARY KEY,
    toolName VARCHAR2(100),
    description VARCHAR2(255)
);

-- 11. CookingSession
CREATE TABLE CookingSession (
    sessionID INTEGER PRIMARY KEY,
    cookedAt TIMESTAMP,
    notes CLOB,
    email VARCHAR2(254),
    FOREIGN KEY (email)
        REFERENCES "User"(email)
);

-- 12. Requires
CREATE TABLE Requires (
    recipeID INTEGER,
    ingredientName VARCHAR2(100),
    quantityRequired DECIMAL(12,3),
    PRIMARY KEY (recipeID, ingredientName),
    FOREIGN KEY (recipeID)
        REFERENCES Recipe(recipeID)
        ON DELETE CASCADE,
    FOREIGN KEY (ingredientName)
        REFERENCES Ingredient(ingredientName),
    CHECK (quantityRequired > 0)
);

-- 13. Uses
CREATE TABLE Uses (
    recipeID INTEGER,
    toolID INTEGER,
    PRIMARY KEY (recipeID, toolID),
    FOREIGN KEY (recipeID)
        REFERENCES Recipe(recipeID)
        ON DELETE CASCADE,
    FOREIGN KEY (toolID)
        REFERENCES CookingTool(toolID)
);



-- 14. Prepares
CREATE TABLE Prepares (
    recipeID INTEGER,
    sessionID INTEGER,
    servingsPrepared INTEGER,
    PRIMARY KEY (recipeID, sessionID),
    FOREIGN KEY (recipeID)
        REFERENCES Recipe(recipeID)
        ON DELETE CASCADE,
    FOREIGN KEY (sessionID)
        REFERENCES CookingSession(sessionID),
    CHECK (servingsPrepared > 0)
);

-- 15. Consumes
CREATE TABLE Consumes (
    batchID INTEGER,
    sessionID INTEGER,
    quantityUsed DECIMAL(12,3),
    PRIMARY KEY (batchID, sessionID),
    FOREIGN KEY (batchID)
        REFERENCES IngredientBatch(batchID),
    FOREIGN KEY (sessionID)
        REFERENCES CookingSession(sessionID),
    CHECK (quantityUsed > 0)
);

-- 1. User
INSERT INTO "User" VALUES ('byf@exmaple','Yunfeng Bu', 3);
INSERT INTO "User" VALUES ('gio@example', 'gio', 5);
INSERT INTO "User" VALUES ('jeff@example', 'jeff', 2);
INSERT INTO "User" VALUES ('shawn@example', 'Shawn', 7);
INSERT INTO "User" VALUES ('jhx@example', 'Haoxi Jiang', 1);

-- 2. Ingredient
INSERT INTO Ingredient VALUES ('Chicken Breast', 'Meat', 'g');
INSERT INTO Ingredient VALUES ('Rice', 'Grain', 'g');
INSERT INTO Ingredient VALUES ('Tomato', 'Vegetable', 'g');
INSERT INTO Ingredient VALUES ('Pasta', 'Grain', 'g');
INSERT INTO Ingredient VALUES ('Milk', 'Dairy', 'mL');

-- 3. StorageLocation
INSERT INTO StorageLocation VALUES
(1, 'Alice Fridge', 'Kitchen refrigerator', 'byf@exmaple');
INSERT INTO StorageLocation VALUES
(2, 'Bob Pantry', 'Dry food storage', 'gio@example');
INSERT INTO StorageLocation VALUES
(3, 'Charlie Fridge', 'Main refrigerator', 'jeff@example');
INSERT INTO StorageLocation VALUES
(4, 'Diana Pantry', 'Kitchen cupboard', 'shawn@example');
INSERT INTO StorageLocation VALUES
(5, 'Ethan Fridge', 'Mini refrigerator', 'jhx@example');


-- 4. IngredientBatch
INSERT INTO IngredientBatch VALUES
(1, 1000, DATE '2026-11-01', DATE '2026-10-20',
 1000, 550, 'Chicken Breast', 1);

INSERT INTO IngredientBatch VALUES
(2, 2000, DATE '2027-04-01', DATE '2026-10-19',
 2000, 1160, 'Rice', 2);

INSERT INTO IngredientBatch VALUES
(3, 500, DATE '2026-10-30', DATE '2026-10-21',
 500, 255, 'Tomato', 3);

INSERT INTO IngredientBatch VALUES
(4, 1200, DATE '2027-06-01', DATE '2026-10-18',
 1200, 680, 'Pasta', 4);

INSERT INTO IngredientBatch VALUES
(5, 800, DATE '2026-10-29', DATE '2026-10-22',
 800, 445, 'Milk', 5);

-- 5. ColdStorage
INSERT INTO ColdStorage VALUES (1, 4, 'Refrigeration');
INSERT INTO ColdStorage VALUES (3, 3, 'Refrigeration');
INSERT INTO ColdStorage VALUES (5, 4, 'Refrigeration');

-- Additional locations for at least 5 tuples
INSERT INTO StorageLocation VALUES
(6, 'Alice Freezer', 'Frozen food storage', 'byf@exmaple');
INSERT INTO StorageLocation VALUES
(7, 'Bob Freezer', 'Frozen ingredients', 'gio@example');

INSERT INTO ColdStorage VALUES (6, -18, 'Freezing');
INSERT INTO ColdStorage VALUES (7, -18, 'Freezing');

INSERT INTO IngredientBatch VALUES
(6, 900, DATE '2026-11-20', DATE '2026-11-05',
 900, 725, 'Chicken Breast', 7);
INSERT INTO IngredientBatch VALUES
(7, 600, DATE '2026-11-14', DATE '2026-11-04',
 600, 495, 'Tomato', 2);
INSERT INTO IngredientBatch VALUES
(8, 1000, DATE '2026-11-12', DATE '2026-11-03',
 1000, 820, 'Milk', 7);

-- 6. AmbientStorage
INSERT INTO AmbientStorage VALUES (2, 'Low', 'Dry');
INSERT INTO AmbientStorage VALUES (4, 'Medium', 'Dry');

-- Additional locations for at least 5 tuples
INSERT INTO StorageLocation VALUES
(8, 'Charlie Pantry', 'Dry storage', 'jeff@example');
INSERT INTO StorageLocation VALUES
(9, 'Diana Shelf', 'Kitchen shelf', 'shawn@example');
INSERT INTO StorageLocation VALUES
(10, 'Ethan Pantry', 'Food cupboard', 'jhx@example');

INSERT INTO AmbientStorage VALUES (8, 'Low', 'Dry');
INSERT INTO AmbientStorage VALUES (9, 'Medium', 'Normal');
INSERT INTO AmbientStorage VALUES (10, 'Low', 'Dry');

-- 7. WasteEvent
INSERT INTO WasteEvent VALUES
(1, 50, DATE '2026-10-22', 'Spoiled', 1);
INSERT INTO WasteEvent VALUES
(2, 100, DATE '2026-10-23', 'Excess food', 2);
INSERT INTO WasteEvent VALUES
(3, 20, DATE '2026-10-23', 'Damaged', 3);
INSERT INTO WasteEvent VALUES
(4, 70, DATE '2026-10-24', 'Contaminated', 4);
INSERT INTO WasteEvent VALUES
(5, 30, DATE '2026-10-24', 'Spoiled', 5);
INSERT INTO WasteEvent VALUES
(6, 25, DATE '2026-10-25', 'Excess food', 1);
INSERT INTO WasteEvent VALUES
(7, 40, DATE '2026-11-02', 'Expired', 1);
INSERT INTO WasteEvent VALUES
(8, 35, DATE '2026-11-03', 'Expired', 1);
INSERT INTO WasteEvent VALUES
(9, 60, DATE '2026-10-26', 'Excess food', 2);
INSERT INTO WasteEvent VALUES
(10, 45, DATE '2026-10-29', 'Spoiled', 2);
INSERT INTO WasteEvent VALUES
(11, 80, DATE '2026-11-04', 'Excess food', 2);
INSERT INTO WasteEvent VALUES
(12, 30, DATE '2026-11-10', 'Contaminated', 2);
INSERT INTO WasteEvent VALUES
(13, 25, DATE '2026-11-15', 'Spoiled', 2);
INSERT INTO WasteEvent VALUES
(14, 15, DATE '2026-10-27', 'Spoiled', 3);
INSERT INTO WasteEvent VALUES
(15, 40, DATE '2026-10-31', 'Expired', 3);
INSERT INTO WasteEvent VALUES
(16, 35, DATE '2026-11-01', 'Expired', 3);
INSERT INTO WasteEvent VALUES
(17, 25, DATE '2026-11-02', 'Spoiled', 3);
INSERT INTO WasteEvent VALUES
(18, 10, DATE '2026-11-03', 'Damaged', 3);
INSERT INTO WasteEvent VALUES
(19, 50, DATE '2026-11-08', 'Spoiled', 4);
INSERT INTO WasteEvent VALUES
(20, 60, DATE '2026-10-30', 'Expired', 5);
INSERT INTO WasteEvent VALUES
(21, 45, DATE '2026-10-31', 'Expired', 5);
INSERT INTO WasteEvent VALUES
(22, 20, DATE '2026-11-01', 'Spoiled', 5);
INSERT INTO WasteEvent VALUES
(23, 30, DATE '2026-11-09', 'Spoiled', 7);
INSERT INTO WasteEvent VALUES
(24, 40, DATE '2026-11-16', 'Expired', 7);
INSERT INTO WasteEvent VALUES
(25, 20, DATE '2026-11-17', 'Expired', 7);
INSERT INTO WasteEvent VALUES
(26, 15, DATE '2026-11-07', 'Damaged', 7);
INSERT INTO WasteEvent VALUES
(27, 50, DATE '2026-11-12', 'Spoiled', 6);
INSERT INTO WasteEvent VALUES
(28, 80, DATE '2026-11-21', 'Expired', 6);
INSERT INTO WasteEvent VALUES
(29, 45, DATE '2026-11-18', 'Spoiled', 6);
INSERT INTO WasteEvent VALUES
(30, 120, DATE '2026-11-13', 'Expired', 8);
INSERT INTO WasteEvent VALUES
(31, 60, DATE '2026-11-10', 'Spoiled', 8);

-- 8. Recipe
INSERT INTO Recipe VALUES (101, 'Chicken Stir Fry', 2, 30);
INSERT INTO Recipe VALUES (102, 'Steamed Rice', 4, 25);
INSERT INTO Recipe VALUES (103, 'Tomato Soup', 2, 40);
INSERT INTO Recipe VALUES (104, 'Boiled Pasta', 3, 20);
INSERT INTO Recipe VALUES (105, 'Warm Milk', 1, 5);

-- 9. RecipeStep
INSERT INTO RecipeStep VALUES
(101, 1, 'Cut chicken into small pieces and cook thoroughly.', 20);
INSERT INTO RecipeStep VALUES
(102, 1, 'Wash rice and cook with water.', 25);
INSERT INTO RecipeStep VALUES
(103, 1, 'Chop tomatoes and simmer until soft.', 30);
INSERT INTO RecipeStep VALUES
(104, 1, 'Boil pasta in salted water.', 15);
INSERT INTO RecipeStep VALUES
(105, 1, 'Heat milk gently in a saucepan.', 5);

-- 10. CookingTool
INSERT INTO CookingTool VALUES
(1, 'Frying Pan', 'Used for frying food');
INSERT INTO CookingTool VALUES
(2, 'Rice Cooker', 'Electric rice cooker');
INSERT INTO CookingTool VALUES
(3, 'Soup Pot', 'Large cooking pot');
INSERT INTO CookingTool VALUES
(4, 'Saucepan', 'Small cooking pan');
INSERT INTO CookingTool VALUES
(5, 'Stove', 'Kitchen heating appliance');

-- 11. CookingSession
INSERT INTO CookingSession VALUES
(201, TIMESTAMP '2026-10-20 18:00:00',
 'Cooked dinner', 'byf@exmaple');

INSERT INTO CookingSession VALUES
(202, TIMESTAMP '2026-10-19 12:00:00',
 'Prepared lunch', 'gio@example');

INSERT INTO CookingSession VALUES
(203, TIMESTAMP '2026-10-21 19:00:00',
 'Made tomato soup', 'jeff@example');

INSERT INTO CookingSession VALUES
(204, TIMESTAMP '2026-10-18 17:30:00',
 'Prepared pasta', 'shawn@example');

INSERT INTO CookingSession VALUES
(205, TIMESTAMP '2026-10-22 08:00:00',
 'Prepared breakfast', 'jhx@example');

-- 12. Requires
INSERT INTO Requires VALUES (101, 'Chicken Breast', 300);
INSERT INTO Requires VALUES (102, 'Rice', 500);
INSERT INTO Requires VALUES (103, 'Tomato', 100);
INSERT INTO Requires VALUES (104, 'Pasta', 400);
INSERT INTO Requires VALUES (105, 'Milk', 200);

-- 13. Uses
INSERT INTO Uses VALUES (101, 1);
INSERT INTO Uses VALUES (102, 2);
INSERT INTO Uses VALUES (103, 3);
INSERT INTO Uses VALUES (104, 4);
INSERT INTO Uses VALUES (105, 5);

-- 14. Prepares
INSERT INTO Prepares VALUES (101, 201, 2);
INSERT INTO Prepares VALUES (102, 202, 4);
INSERT INTO Prepares VALUES (103, 203, 2);
INSERT INTO Prepares VALUES (104, 204, 3);
INSERT INTO Prepares VALUES (105, 205, 1);

-- 15. Consumes
INSERT INTO Consumes VALUES (1, 201, 300);
INSERT INTO Consumes VALUES (2, 202, 500);
INSERT INTO Consumes VALUES (3, 203, 100);
INSERT INTO Consumes VALUES (4, 204, 400);
INSERT INTO Consumes VALUES (5, 205, 200);

COMMIT;