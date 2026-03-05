# IMS (Inventory Management System) - Complete Project Documentation

## PROJECT OVERVIEW

**Project Name:** S.P. Spinning Mills - Inventory Management System (IMS)  
**Location:** `E:\IMS1-28022026\`  
**Type:** Full-stack web application (Node.js/Express backend + Vanilla JS frontend + SQLite database)  
**Last Updated:** February 28, 2026

---

## TECH STACK

### Backend
- **Runtime:** Node.js
- **Framework:** Express.js v5.2.1
- **Database:** SQLite3 (better-sqlite3 v11.10.0)
- **Authentication:** JWT (jsonwebtoken v9.0.3)
- **Password Hashing:** bcryptjs v3.0.3
- **Security:** Helmet v8.1.0, CORS v2.8.5, express-rate-limit v8.2.1
- **Validation:** express-validator v7.3.1
- **Logging:** Winston v3.19.0, Morgan v1.10.1
- **PDF Generation:** pdfkit v0.17.2
- **QR Code Generation:** qrcode v1.5.4
- **Excel Generation:** exceljs v4.4.0
- **Email:** nodemailer v7.0.11

### Frontend
- **HTML5** (Vanilla)
- **CSS3** (Inline + basic styling)
- **JavaScript** (Vanilla ES6+)
- **No frameworks** (pure DOM manipulation)

### Database
- **SQLite3** with WAL mode enabled

---

## DIRECTORY STRUCTURE

```
E:\IMS1-28022026\
├── backend/
│   ├── src/
│   │   ├── app.js                    # Express app setup, routes mounting
│   │   ├── config/
│   │   │   └── database.js           # DB connection, initialization, migrations
│   │   ├── middleware/
│   │   │   └── auth.js               # JWT authentication middleware
│   │   ├── routes/
│   │   │   ├── auth.js               # Login/logout endpoints
│   │   │   ├── items.js              # Item CRUD endpoints (with has_serial)
│   │   │   ├── stock.js              # Stock operations (receive/issue, serials, history)
│   │   │   ├── users.js              # User management
│   │   │   ├── departments.js        # Department management
│   │   │   └── roles.js              # Role management
│   │   ├── models/                   # (Reserved for future use)
│   │   ├── services/                 # (Reserved for future use)
│   │   └── utils/
│   │       └── logger.js             # Winston logger configuration
│   ├── public/
│   │   ├── index.html                # Single-page app HTML
│   │   ├── js/
│   │   │   ├── auth.js               # All frontend JS logic (1600+ lines)
│   │   │   └── api.js                # API helper functions
│   │   ├── css/                      # (Styling in HTML for now)
│   │   ├── assets/
│   │   │   ├── icons/
│   │   │   ├── qr-codes/
│   │   │   └── exports/
│   ├── data/
│   │   └── ims.db                    # SQLite database file
│   ├── scripts/
│   │   └── init-admin.js             # Initial admin creation script
│   ├── server.js                     # Server entry point
│   └── package.json
├── database/
│   └── schema.sql                    # Database schema (migrations handled in code)
├── backups/                          # Database backup directory
├── data/                             # General data directory
├── docs/                             # Documentation
├── scripts/                          # Utility scripts
└── PROJECT_DOCUMENTATION.md          # This file
```

---

## DATABASE SCHEMA

### Tables

#### 1. **roles**
- `id` (INTEGER PRIMARY KEY)
- `name` (TEXT UNIQUE) - super_admin, department_admin, store_keeper, technician, viewer, auditor
- `description` (TEXT)
- `permissions` (TEXT - JSON string array)
- `created_at` (TIMESTAMP)

#### 2. **departments**
- `id` (INTEGER PRIMARY KEY)
- `name` (TEXT UNIQUE)
- `code` (TEXT)
- `is_active` (INTEGER DEFAULT 1)
- `created_at` (TIMESTAMP)

#### 3. **users**
- `id` (INTEGER PRIMARY KEY)
- `username` (TEXT UNIQUE)
- `password_hash` (TEXT)
- `full_name` (TEXT)
- `email` (TEXT)
- `department_id` (INTEGER FK)
- `role_id` (INTEGER FK)
- `is_active` (INTEGER DEFAULT 1)
- `created_at` (TIMESTAMP)

#### 4. **items**
- `id` (INTEGER PRIMARY KEY)
- `name` (TEXT NOT NULL)
- `category` (TEXT)
- `unit` (TEXT - Nos/Box/Pc)
- `min_quantity` (INTEGER DEFAULT 0)
- `has_serial` (INTEGER DEFAULT 0) ⭐ **Serial tracking flag**
- `location_id` (INTEGER FK)
- `department_id` (INTEGER)
- `qr_code` (TEXT UNIQUE)
- `created_at` (TIMESTAMP)

#### 5. **locations**
- `id` (INTEGER PRIMARY KEY)
- `name` (TEXT UNIQUE) - e.g., "Shelf1 Rack3 Bin2"
- `created_at` (TIMESTAMP)

#### 6. **stock**
- `id` (INTEGER PRIMARY KEY)
- `item_id` (INTEGER FK)
- `quantity_on_hand` (INTEGER DEFAULT 0)
- `quantity_reserved` (INTEGER DEFAULT 0)
- `updated_at` (TIMESTAMP)

#### 7. **stock_history**
- `id` (INTEGER PRIMARY KEY)
- `item_id` (INTEGER FK)
- `movement_type` (TEXT - 'RECEIVE' or 'ISSUE')
- `quantity` (INTEGER)
- `stock_before` (INTEGER)
- `stock_after` (INTEGER)
- `reference` (TEXT - PO/GRN/Ticket number)
- `issued_to` (TEXT)
- `serial_number` (TEXT) ⭐ **Comma-separated serial list**
- `created_by` (INTEGER FK - user_id)
- `created_at` (TIMESTAMP)

#### 8. **item_units** ⭐ **Serial tracking table**
- `id` (INTEGER PRIMARY KEY)
- `item_id` (INTEGER FK)
- `serial_number` (TEXT NOT NULL)
- `status` (TEXT DEFAULT 'in_stock') - 'in_stock' or 'issued'
- `issued_to` (TEXT)
- `issued_date` (TEXT)
- `reference` (TEXT)
- `notes` (TEXT)
- `created_at` (TIMESTAMP)

---

## AUTHENTICATION & AUTHORIZATION

### Login Flow
1. User enters username/password in login form
2. `/api/auth/login` (POST) receives credentials
3. Password validated against bcrypt hash
4. JWT token generated with: `{id, username, role, department_id, iat, exp}`
5. Token stored in `localStorage` as `ims_token`
6. User object also stored as `ims_user` (JSON)
7. UI toggles from login section to app layout

### Authorization
- All backend routes except `/api/auth/login` require **authMiddleware**
- Middleware extracts JWT, verifies signature, sets `req.user`
- Role-based access control enforced per route:
  - **super_admin:** All actions
  - **department_admin:** Can create/edit items, manage stock, view reports
  - **store_keeper:** Can receive/issue stock, view stock/transactions
  - **technician:** Can only issue stock
  - **viewer:** Read-only access to stock
  - **auditor:** Read-only audit/report access

---

## BACKEND API ENDPOINTS

### Authentication
- `POST /api/auth/login` - Login (no auth required)
- `POST /api/auth/logout` - Logout

### Items (require authMiddleware)
- `GET /api/items` - List all items (returns `has_serial`)
- `GET /api/items/:id` - Get single item detail (returns `has_serial`)
- `POST /api/items` - Create new item (requires department_admin, accepts `has_serial`)
- `PUT /api/items/:id` - Update item (requires department_admin, accepts `has_serial`)
- `DELETE /api/items/:id` - Delete item (requires department_admin)

### Stock (require authMiddleware)
- `GET /api/stock` - Get stock list with available/issued unit counts
- `GET /api/stock/low` - Get low-stock items (on_hand < min_quantity)
- `POST /api/stock/receive` - Receive stock (accepts `serial_numbers` array)
  - Creates `item_units` rows if `has_serial=1`
  - Returns updated stock
- `POST /api/stock/issue` - Issue stock (accepts `selected_serials` array)
  - Updates `item_units` status to 'issued' if applicable
  - Returns updated stock
- `GET /api/stock/history` - Get stock transaction history (filter by item_id, date range, type)
  - Returns `serial_number` field (comma-separated or null)
- `GET /api/stock/item-units` - Fetch serial units (query: item_id, status)
  - Used by frontend to populate issue serial checkboxes

### Users (require authMiddleware)
- `GET /api/users` - List all users
- `POST /api/users` - Create user
- `GET /api/users/:id` - Get user detail
- `PUT /api/users/:id` - Update user
- `DELETE /api/users/:id` - Delete user

### Departments (require authMiddleware)
- `GET /api/departments` - List all departments
- `POST /api/departments` - Create department
- `GET /api/departments/:id` - Get department detail
- `PUT /api/departments/:id` - Update department
- `DELETE /api/departments/:id` - Delete department

### Roles (require authMiddleware)
- `GET /api/roles` - List all roles (with permissions JSON)

### System
- `GET /health` - Health check (no auth) - Tests DB connectivity

---

## FRONTEND FEATURES & UI VIEWS

### Single-Page App Layout
After login, user sees:
- **Top bar:** Company name, user info, logout link
- **Sidebar:** Navigation buttons (Stock, Items, Transactions, Masters, Reports)
- **Main content:** Dynamic view area that switches based on sidebar selection

### View 1: Stock (view-stock)
**Purpose:** Manage current inventory and stock operations

**Sections:**
1. **Current Stock Table**
   - Columns: ID, Item Name, Category, Unit, On Hand, Reserved, Available, Location
   - For serial items: "Available: X | Issued: Y" instead of single number
   - Click row to select item and show details

2. **Stock Operations**
   - **Search/Select Item:**
     - Text input to filter items by name (multi-word AND matching)
     - Dropdown showing filtered results
     - Keyboard navigation (arrows + Enter) triggers info display
     - Mouse click also triggers display
   
   - **Selected Item Info Box** (blue, appears when item selected)
     - Item name, category, unit, location
     - "Has Serial: YES/NO" indicator
     - On Hand, Reserved, Available, Min Qty metrics
   
   - **Receive Stock Form:**
     - Quantity input
     - Serial input fields (appear only if item has_serial=1, one per qty)
     - Reference field (PO/GRN/Notes)
     - Date field (defaults to today, can be overridden)
     - "Receive" button
   
   - **Issue Stock Form:**
     - Quantity input
     - Serial checkboxes (appear only if item has_serial=1, shows available units from item_units table)
     - "Issued To" field (user/department name)
     - Reference field (Job/Ticket/Notes)
     - Date field (defaults to today)
     - "Issue" button

3. **Low Stock Alert Section**
   - Red banner at top showing items below minimum qty
   - Table of low-stock items with current/min quantities

### View 2: Items (view-items)
**Purpose:** Manage item master data

**Sections:**
1. **Add/Edit Item Form**
   - Item Name (required)
   - Category
   - Unit (dropdown suggestion: Nos/Box/Pc)
   - Minimum Quantity
   - Location (creates location on-the-fly if new)
   - **Has Serial Number** checkbox ⭐ (shows YES/NO in table)
   - Button: "Add Item" or "Update Item" (toggles based on edit mode)

2. **Items List Table**
   - Columns: ID, Name, Category, Unit, Serial?, Min Qty, Location, Action buttons
   - Edit button: Loads item into form, changes button to "Update Item"
   - Delete button: Removes item (shows success/error message)

### View 3: Transactions (view-transactions)
**Purpose:** View stock transaction history (audit trail)

**Sections:**
1. **Filter Controls**
   - Item dropdown (All Items or specific)
   - From Date / To Date
   - Type filter: All / RECEIVE / ISSUE
   - "Load History" button

2. **History Table**
   - Columns: Date & Time, Item, Type, **Serial No**, Qty, Before, After, Reference, Issued To, User
   - Rows show transaction records
   - Serial No column shows comma-separated serials (or blank if none)
   - Display format: +100 for RECEIVE, -50 for ISSUE

### View 4: Masters (view-masters)
**Purpose:** Manage system reference data

*Only visible to department_admin and super_admin*

**Sections:**
1. **Departments Master**
   - Code, Name inputs
   - Add/Update/Delete buttons
   - List table with actions

2. **Users Master**
   - Username, Password, Full Name, Email
   - Department dropdown
   - Role dropdown
   - Active status toggle
   - Add/Update/Delete buttons
   - List table

3. **Roles (Read-only)**
   - Display existing roles with permissions

### View 5: Reports (view-reports)
**Purpose:** Analytics and reporting

**Sections:**
1. **Stock Summary**
   - Total Items, Items in Stock, Total Quantity

2. **Movement Summary** (date range filters)
   - Total Received, Total Issued, Net Movement, Transaction Count

---

## SERIAL NUMBER TRACKING FEATURE ⭐

### Overview
Users can optionally enable serial tracking for items. Each unit (individual piece) gets a unique serial number.

### How It Works

**When receiving stock for a serial item:**
1. User ticks "Has Serial Number" when creating the item
2. When receiving, for each quantity a serial input field appears
3. User enters unique serial numbers (e.g., "BRO-2024-001")
4. On submit: Backend inserts rows into `item_units` table (one per serial)
5. `item_units.status` set to 'in_stock'
6. History record saves comma-separated serials

**When issuing stock for a serial item:**
1. User selects item with has_serial=1
2. Dropdown fetches all "in_stock" serial units via `/api/stock/item-units?item_id=X&status=in_stock`
3. Shows checkboxes with serial numbers
4. User ticks which serials to issue
5. On submit: Backend updates `item_units.status` to 'issued' for selected serials
6. History record saves comma-separated issued serials

**Stock Page Display:**
- For regular items: Shows "Available: X" as single number
- For serial items: Shows "Available: X | Issued: Y" (counts from item_units table)

**Transactions Page:**
- Serial No column displays the serial numbers from that transaction

---

## KEY JAVASCRIPT FUNCTIONS (auth.js)

### Initialization & Auth
- `handleLogin()` - Processes login form
- `handleLogout()` - Clears tokens, returns to login
- `showAppLayout()` - Switches UI after successful login
- `initializeRoleBasedUI(user)` - Shows/hides sidebar buttons based on role

### Stock Operations
- `loadStock()` - Fetches and displays stock table, adds click handlers
- `initStockItemSelect()` - Sets up dropdown change listener (with keyboard support for arrows/Enter)
- `renderReceiveSerialInputs(item)` - Shows N serial input fields based on qty
- `loadIssueSerialCheckboxes(item)` - Fetches available serials and renders checkboxes
- `handleReceiveStock()` - Collects form data and POSTs to `/api/stock/receive`
- `handleIssueStock()` - Collects selected serials and POSTs to `/api/stock/issue`

### Items Management
- `loadItems()` - Fetches and displays items table
- `handleAddItem()` - Creates new item (collects has_serial checkbox)
- `handleEditItem(itemId)` - Loads item into form (sets has_serial checkbox)
- `handleUpdateItem(itemId)` - Updates item (includes has_serial in payload)
- `handleDeleteItem(itemId)` - Deletes item

### History & Reporting
- `loadHistory()` - Fetches history with date/item/type filters (displays serial_number field)
- `populateHistoryItemsDropdown()` - Fills history item filter
- `loadLowStock()` - Gets low-stock items
- `loadStockSummary()` - Calculates summary totals
- `loadMovementSummary()` - Calculates received/issued totals

### Masters Management
- `handleAddDepartment()`, `handleEditDepartment()`, `handleUpdateDepartment()`, `handleDeleteDepartment()`
- `loadDepartmentsForMaster()` - Lists departments
- `handleAddUser()`, `handleEditUser()`, `handleUpdateUser()`, `handleDeleteUser()`
- `loadUsers()`, `loadDepartmentsAndRoles()` - Populate dropdowns

### Helpers
- `formatDate(dateStr)` - Converts ISO to "DD/MM/YYYY HH:MM"
- `apiRequest(url, options)` - Fetch wrapper with JWT token + error handling
- `rebuildItemSelectOptions(filterText)` - Re-renders dropdown based on search text
- `initTransactionDates()` - Sets today's date for receive/issue forms
- `showView(viewId)` - Switches active sidebar view

---

## API REQUEST PATTERN

```javascript
const res = await apiRequest('/api/items', {
  method: 'POST',
  body: JSON.stringify({
    name: 'Item Name',
    category: 'Category',
    unit: 'Nos',
    min_quantity: 10,
    location: 'Shelf1',
    has_serial: 1  // 1 or 0
  })
});
if (res.success) {
  // Show success message
} else {
  // Show error
}
```

**JWT Token is automatically attached** in the `apiRequest()` helper via Authorization header.

---

## COMMON WORKFLOWS

### Creating a Serial-Tracked Item
1. Go to **Items** view
2. Fill name, category, unit, min_qty, location
3. **Check "Has Serial Number"**
4. Click "Add Item"
5. Item appears in table with "Serial?" = "Yes"

### Receiving Serial Item (e.g., 5 units of Bearing BRO-2024)
1. Go to **Stock** view
2. Select item (dropdown or click row)
3. See "Has Serial: YES" in blue info box
4. Enter Qty = 5
5. **5 serial input fields appear** (Serial Number 1, 2, 3, 4, 5)
6. Enter: "BRO-2024-001", "BRO-2024-002", ..., "BRO-2024-005"
7. Enter reference (e.g., "PO123")
8. Click "Receive"
9. 5 rows inserted into `item_units` with status='in_stock'

### Issuing 2 of those Bearings
1. Go to **Stock** view
2. Select same item
3. See info showing "Available: 5 | Issued: 0"
4. In Issue form, see checkboxes:
   - ☐ BRO-2024-001
   - ☐ BRO-2024-002
   - ☐ BRO-2024-003
   - ☐ BRO-2024-004
   - ☐ BRO-2024-005
5. Check first 2: BRO-2024-001, BRO-2024-002
6. Enter Qty = 2, Issued To = "John Doe", Reference = "JOB456"
7. Click "Issue"
8. Those 2 rows updated to status='issued' with issued_to, issued_date
9. Stock page now shows "Available: 3 | Issued: 2"

### Viewing Transaction History with Serials
1. Go to **Transactions** (history-table)
2. Filter by item or date range
3. See columns: Date, Item, Type, **Serial No**, Qty, Before, After, Reference, User
4. Serial No shows "BRO-2024-001,BRO-2024-002" for that transaction record

---

## ERROR HANDLING

### Frontend
- API errors caught in `apiRequest()` helper (throws custom Error with message)
- User sees error messages as red `.error` divs under each form
- Success messages shown as green `.success` divs
- Console logs detailed error info

### Backend
- All routes wrapped in try/catch
- Validation via express-validator (where used)
- Returns JSON: `{success: false, message: "...", error: "..."}`
- HTTP status codes: 400 (bad request), 403 (forbidden), 404 (not found), 500 (server error)
- Winston logger logs all errors to console + file

---

## DEPLOYMENT CHECKLIST

1. **Environment Setup**
   - Create `.env` file with PORT, HOST, DB_PATH
   - Run `npm install`

2. **Database**
   - First run: Server auto-creates schema + default roles via migrations
   - Run `node scripts/init-admin.js` to create super_admin user

3. **Server Start**
   - `npm run dev` (use nodemon for development)
   - or `npm start` (production)
   - Server listens on http://0.0.0.0:3000

4. **Browser Access**
   - Navigate to `http://localhost:3000`
   - Login with admin credentials

---

## FUTURE ENHANCEMENTS

- Barcode scanning integration
- Multi-location support (transfer between locations)
- Stock reconciliation/audit workflow
- Batch operations (receive/issue multiple items)
- Mobile app version
- Advanced reporting (graphs, exports to PDF/Excel)
- Email notifications for low stock
- Approval workflows for high-value stock movements
- API rate limiting refinement
- Database backup automation

---

## NOTES FOR AI ASSISTANT (Codex)

**When working on this project, remember:**

1. **All backend routes must use authMiddleware** unless explicitly needed for public access (only login is public)
2. **Serial tracking is optional per item** - always check `has_serial` flag before showing serial UI
3. **Transactions should be atomic** - use `db.transaction()` when multiple operations must succeed together
4. **Frontend is vanilla JS** - no React/Vue, all DOM manipulation via direct getElementById and innerHTML
5. **No build step** - backend serves static HTML/JS directly; frontend is interpreted in browser
6. **JWT tokens live in localStorage** - always attach to requests via Authorization header
7. **Database transactions use better-sqlite3** - synchronous API, no promises
8. **Time zones** - all dates stored as ISO strings in UTC, formatted for display in 'DD/MM/YYYY HH:MM' format
9. **Permissions stored as JSON string** - parse/stringify when needed
10. **Search filtering** - multi-word AND matching (all words must be present in item name)

---

## CONTACT & CONTEXT

**Company:** S.P. Spinning Mills Private Limited  
**System Purpose:** Track inventory across departments and locations  
**Key Users:** Store keepers, Technicians, Department Admins, Auditors  
**Current Focus:** Serial number tracking for critical components (Bearings, Motors, etc.)

---

*End of Project Documentation*
