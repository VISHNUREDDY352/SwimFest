# excel/ — mock data for the database

Drop spreadsheets here and load them into Supabase with one command.
Your data files stay on this computer (git ignores everything here except this
guide and `templates/`).

## One-time setup

1. Supabase → **Project Settings → API Keys** → copy the **Secret key** (`sb_secret_…`), or under **Legacy API Keys** the **service_role** key. (Not the Project ID on the General page.)
2. Paste it into `backend/.env`:
   ```
   SUPABASE_SERVICE_ROLE_KEY=eyJ...
   ```
   It can write to every table, so never put it in `frontend/` or commit it.
3. Test the connection: `npm run db:status` (shows how many rows each table has).

## Add mock data

1. Copy `templates/SwimFest_mock_data_template.xlsx` into this folder and fill it in.
   The **How to fill** sheet explains every column. Or use one CSV per table,
   named after the table (`swimmers.csv`, `tournaments.csv`, …).
2. `npm run excel:check`: reads every file, checks every row against the live
   database and shows the first row of each table as it will be saved.
   **Nothing is saved.**
3. `npm run excel:import`: saves it. If any row has a problem, nothing is saved
   and you get a list of what to fix (file, sheet, row and column).
4. `npm run excel:undo`: removes everything the imports added, including
   mock login accounts.

Only one file? `npm run excel:check -- --file mydata.xlsx`

## Linking rows: `_ref`

Give a row a short key in the `_ref` column (e.g. `T1`), then point at it from
another sheet with `ref:T1`:

| tournaments › _ref | title |   | swimmers › _ref | full_name |   | event_entries › swimmer_id | tournament_id |
|---|---|---|---|---|---|---|---|
| T1 | Mock Winter Meet | | S1 | Asha R | | ref:S1 | ref:T1 |

Keys from earlier imports keep working, so you can add more data later.
Sheets are imported in this order: users → academies → coaches → organizers →
tournaments → swimmers → bookings → event_entries → heat_rows.

## Friendly formats

- **Dates**: `2027-01-10`, `10/01/2027` (day first) or a real Excel date.
  `registration_deadline` given as a date means the end of that day, Indian time.
- **Yes/no columns**: `yes` / `no`.
- **Lists** (`events_offered`, `pool_lengths`): separate with `;`.
- **Times** (`seed_time_ms`, `finish_time_ms`): `00:34.50`, `34.50` or `NT`.
- **Phones**: any 10-digit Indian mobile; saved as `+91XXXXXXXXXX`.
- **Fixed values** (status, gender, category…) aren't case-sensitive: `published` works.

## Mock login accounts (`users` sheet)

Each row creates a real, already-confirmed Supabase login with the given role.
Leave `password` blank to get a random one; it's written to
`excel/.imported.json` (on this computer only) so you can sign in as that user.
Use made-up emails such as `parent1@swimfest.test`.
