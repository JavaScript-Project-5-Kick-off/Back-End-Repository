# API routes

All paths below are relative to `/api`. Routes marked **Admin** require an admin account. **Company/Admin** routes require either role; companies are limited to their own resources where noted. **Authenticated** routes require a logged-in account. Other routes are public.

## Health

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/health` | Public | Checks database connectivity and reports API health. |

## Authentication

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| POST | `/auth/register` | Public | Registers a customer account and returns its session token and user details. |
| POST | `/auth/login` | Public | Authenticates an account and returns its session token and user details. |
| GET | `/auth/me` | Authenticated | Returns the current account details. |

## Buses

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/buses` | Public | Lists buses; a company account sees only its own buses. |
| POST | `/buses` | Company/Admin | Creates a bus. Admins choose the company; company accounts use their linked company. |
| PUT | `/buses/:id` | Company/Admin | Updates a bus; company accounts can update only their own buses. |
| DELETE | `/buses/:id` | Company/Admin | Deletes an unused bus; company accounts can delete only their own buses. |

## Routes and schedules

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/routes` | Public | Lists routes between cities. |
| POST | `/routes` | Company/Admin | Creates a route. |
| PUT | `/routes/:id` | Company/Admin | Updates a route. |
| DELETE | `/routes/:id` | Company/Admin | Deletes a route that is not used by a trip and its associated schedules. |
| GET | `/schedules` | Public | Lists schedules; a company account sees only its own. |
| POST | `/schedules` | Company/Admin | Creates a trip schedule using a bus and route; company accounts can use only their own buses. |
| PUT | `/schedules/:id` | Company/Admin | Updates a schedule; company accounts can update only their own. |
| DELETE | `/schedules/:id` | Company/Admin | Deletes a schedule; company accounts can delete only their own. |

## Trips

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/cities` | Public | Lists city names. |
| GET | `/trips` | Public | Searches upcoming trips by origin, destination, date, and passenger count. |
| GET | `/trips/:id/seats` | Public | Returns trip details and the taken seats. |

## Bookings and payments

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| POST | `/bookings` | Public; optional login | Books up to six seats on an upcoming trip. An account, if logged in, is linked to the booking. |
| GET | `/bookings/my` | Authenticated | Lists the current account's bookings. |
| GET | `/bookings/:code` | Public | Looks up a booking by its code. |
| POST | `/bookings/:code/cancel` | Public | Cancels a booking more than 24 hours before departure and releases its seats. |
| POST | `/payments` | Public | Marks the booking identified by code as paid using the simulated payment method. |

## Company bookings and contact

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/company/bookings` | Company/Admin | Lists bookings; company accounts see bookings for their own trips. |
| POST | `/contact` | Public | Saves a contact message. |

## Administration

All routes in this section require an admin account.

| Method | Path | Who can call it | What it does |
|---|---|---|---|
| GET | `/admin/bookings` | Admin | Lists all bookings. |
| PUT | `/admin/bookings/:id` | Admin | Updates a booking's passenger details or status. |
| DELETE | `/admin/bookings/:id` | Admin | Deletes a booking and its payment records. |
| GET | `/admin/companies` | Admin | Lists bus companies and their owners. |
| POST | `/admin/companies` | Admin | Creates a bus company. |
| PUT | `/admin/companies/:id` | Admin | Updates a bus company. |
| DELETE | `/admin/companies/:id` | Admin | Deletes a company that has no trips. |
| GET | `/admin/finance` | Admin | Returns income, expenses, outcome, and recent monthly totals. |
| POST | `/admin/expenses` | Admin | Records a finance expense. |
| PUT | `/admin/expenses/:id` | Admin | Updates a finance expense. |
| DELETE | `/admin/expenses/:id` | Admin | Deletes a finance expense. |
| GET | `/admin/reports` | Admin | Returns booking and sales totals overall and by company. |
| GET | `/admin/users` | Admin | Lists user accounts. |
| PUT | `/admin/users/:id` | Admin | Updates a user's details, role, or company assignment. |
| DELETE | `/admin/users/:id` | Admin | Deletes a user other than the currently logged-in admin and unlinks their bookings. |
