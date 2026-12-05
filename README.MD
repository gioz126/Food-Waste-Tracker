# CPSC 304 Project – Cooking Inventory & Food Waste Tracker

**Group 66 | 2026W Term 1**

## Project Overview

A cooking inventory and food waste management application that helps users track ingredients, expiration dates, recipes, cooking activities, and food waste.

The goal is to reduce food waste by helping users manage their inventory and make better use of available ingredients.

## Features

- **Inventory Management:** Track ingredients, quantities, and storage locations.
- **Expiration Tracking:** Identify ingredients approaching expiration.
- **Recipe Management:** Browse recipes and required ingredients.
- **Cooking Sessions:** Record prepared meals and ingredient consumption.
- **Food Waste Tracking:** Record discarded ingredients and quantities.
- **Dashboard:** View inventory, cooking activity, and waste reports.

## Tech Stack

- **Frontend:** JavaScript, HTML, CSS
- **Backend:** JavaScript
- **Database:** Oracle SQL

## Team Members

- Giovittorio Orgoglio Bernie – Inventory and Storage Management
- Yunfeng Bu – Recipes and Cooking Sessions
- Jefferson Abraham Dermawan – Waste Tracking and Analytics

## Course Information

**CPSC 304 – Introduction to Relational Databases**

University of British Columbia, Winter Term 1 (2026)

## How to Run
1. **Create a file named .env in the project folder with these lines:**
- ORACLE_USER=`ora_<your CWL>`
- ORACLE_PASS=`<your database password>`
- ORACLE_HOST=`<database host>`
- ORACLE_PORT=`<database port>`
- ORACLE_DBNAME=`<database name>`
- PORT=`<port for the web app>`

2. **Load the tables and sample data. In SQL*Plus, from the project folder:**
- `@<your root path to the setup.sql inside the remote server>`
- The script drops the old tables first, so it can be run again. 

3. **Install dependencies:**
- `npm install` inside the project folder terminal.

4. **On your own computer's terminal, connect the terminal to the remote server.**

5. **Start the app:**
- Open a new terminal, and type `node server.js`, leaving the terminal that connects to the remote server opened.

6. Open `http://localhost:<PORT>` in a browser.