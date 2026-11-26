CPSC 304 Project - Cooking Inventory & Food Waste Tracker
Group 66, 2026W Term 1

How to run
1. Create a file named .env in the project folder with these lines:
     ORACLE_USER=ora_<your CWL>
     ORACLE_PASS=<your database password>
     ORACLE_HOST=<database host>
     ORACLE_PORT=<database port>
     ORACLE_DBNAME=<database name>
     PORT=<port for the web app>
2. Load the tables and sample data. In SQL*Plus, from the project folder:
     start database/setup.sql
   The script does not drop tables yet, so run it on an empty schema.
3. Install dependencies:
     npm install
4. On your own computer, open a database tunnel and set up Instant Client
   using the scripts in scripts/mac or scripts/win.
5. Start the app:
     sh local-start.sh        (Mac, after the Instant Client setup)
     local-start.cmd          (Windows, after the Instant Client setup)
6. Open http://localhost:<PORT> in a browser.
