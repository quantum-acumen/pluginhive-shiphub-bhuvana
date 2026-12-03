# ShipHub – Order Management System

## Project Overview

ShipHub is a simple order management application. It allows users to create orders, view all available orders, and check the details of a particular order.
The application has a React frontend and a Node.js backend. The frontend communicates with the backend through REST APIs.

## Technologies Used

### Frontend
React
TypeScript
Vite
React Router

### Backend
Node.js
Express.js
CORS
dotenv

## Installation and Setup

### 1. Clone the Project

Download or clone the project to your computer.

### 2. Set Up the Backend

Open a terminal and go to the backend folder:

cd shiphub-api


Install the required packages:

npm install

Start the backend:


npm run dev


### 3. Set Up the Frontend

Open another terminal and go to the frontend folder:


cd shiphub-frontend


Install the required packages:


npm install


Start the frontend:

npm run dev

## Available API Endpoints

GET -- `/orders` -- Get all orders 
GET -- `/orders/:id` -- Get an order using its ID 
POST -- `/orders` -- Create a new order 

## Features

1. Create new orders through the backend API.
2. View the list of orders.
3. Open an individual order to view its details.
4. Display loading messages while fetching data.
5. Show error messages when API requests fail.
6. Handle requests for routes that do not exist.# pluginhive-shiphub-bhuvana
