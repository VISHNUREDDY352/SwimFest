/* ============================================================
   SwimFest — tables the Excel importer knows, in import order
   (a table only points at tables above it).
   Each column: [name, required?, help text]
   "ref → x" columns take  ref:KEY  where KEY is the _ref you gave
   a row in table x (in this file or an earlier import), or a real id.
   The live database is still the final check: the importer reads
   its real columns and types before saving anything.
   ============================================================ */
'use strict';

const YES_NO = 'yes / no';

module.exports = [
  {
    table: 'users', pk: 'id', special: true,
    about: 'Login accounts (Supabase Auth + profiles). Create these first so meets, swimmers and organizers can point at them.',
    cols: [
      ['_ref', false, 'Your short key for this row, e.g. U1. Other sheets use ref:U1'],
      ['email', true, 'Login email. Use a made-up domain for mock data, e.g. parent1@swimfest.test'],
      ['full_name', true, 'Name shown in the app'],
      ['role', false, 'swimmer (default) / organizer / event_manager / super_admin'],
      ['phone', false, '10-digit mobile, saved as +91…'],
      ['password', false, 'Leave blank to get a random one (saved only in excel/.imported.json on your computer)'],
    ],
  },
  {
    table: 'academies', pk: 'academy_id',
    about: 'Swimming academies / clubs.',
    cols: [
      ['_ref', false, 'e.g. A1'], ['academy_name', true, 'Must be unique'], ['city', true, ''], ['state', false, 'Default Tamil Nadu'],
      ['address_line', false, ''], ['contact_person', false, ''], ['phone_number', false, ''], ['email_id', false, ''],
      ['pool_length', false, '25m / 50m'], ['lane_count', false, '6 / 8 / 10'], ['pool_type', false, ''], ['registration_no', false, ''],
      ['status', false, 'APPROVED_ACTIVE (default) / PENDING_VERIFICATION / REJECTED'],
    ],
  },
  {
    table: 'coaches', pk: 'coach_id',
    about: 'Coaches, each optionally linked to an academy.',
    cols: [
      ['_ref', false, 'e.g. C1'], ['full_name', true, ''], ['gender', false, ''], ['date_of_birth', false, 'YYYY-MM-DD or an Excel date'],
      ['mobile_number', false, ''], ['email_id', false, ''], ['academy_id', false, 'ref → academies'], ['designation', false, ''],
      ['experience_years', false, 'number'], ['status', false, 'APPROVED_ACTIVE / PENDING_VERIFICATION / REJECTED'],
    ],
  },
  {
    table: 'organizers', pk: 'organizer_id',
    about: 'Organizer profiles. owner_id must point at a users row with role organizer.',
    cols: [
      ['_ref', false, 'e.g. O1'], ['owner_id', true, 'ref → users'], ['org_name', true, ''], ['contact_person', true, ''],
      ['email_id', false, ''], ['phone_number', false, ''], ['city', false, ''], ['state', false, ''], ['registration_no', false, ''],
      ['status', false, 'PENDING_VERIFICATION (default) / APPROVED_ACTIVE / REJECTED'],
    ],
  },
  {
    table: 'tournaments', pk: 'tournament_id',
    about: 'Meets. Use status PUBLISHED for a meet parents can see and enter.',
    cols: [
      ['_ref', false, 'e.g. T1'], ['title', true, 'Must be unique'], ['host_organization', false, ''], ['state', false, 'Default Tamil Nadu'],
      ['city', true, ''], ['venue_name', true, ''], ['pool_length', false, '25m / 50m'], ['pool_lengths', false, 'List, e.g. 50m; 25m'],
      ['lane_count', false, '6 / 8 / 10'], ['start_date', true, 'YYYY-MM-DD'], ['end_date', true, 'YYYY-MM-DD'],
      ['registration_deadline', false, 'YYYY-MM-DD'], ['reg_fee_amount', false, '₹, default 800'], ['relay_add_on_fee', false, '₹, default 300'],
      ['platform_fee', false, '₹, default 50'], ['max_individual_events', false, 'default 3'], ['allow_swim_up', false, YES_NO],
      ['non_medalist_rule', false, YES_NO], ['gateway_option', false, 'OPTION_A_PLATFORM_GATEWAY / OPTION_B_NO_GATEWAY'],
      ['status', false, 'DRAFT / PENDING_APPROVAL / PUBLISHED / CLOSED / LOCKED / COMPLETED …'],
      ['events_offered', false, 'List of races, e.g. 50m Freestyle; 100m Backstroke'], ['poster_url', false, ''], ['created_by', false, 'ref → users'],
    ],
  },
  {
    table: 'swimmers', pk: 'swimmer_id',
    about: 'Swimmers. owner_id is the parent account that manages them.',
    cols: [
      ['_ref', false, 'e.g. S1'], ['owner_id', false, 'ref → users'], ['full_name', true, ''], ['gender', true, 'Boy / Girl'],
      ['date_of_birth', true, 'YYYY-MM-DD'], ['category', false, 'U-10 / U-12 / U-14 / U-16'], ['sfi_serial_no', false, 'Unique if given'],
      ['parent_name', false, ''], ['parent_phone', true, '10-digit mobile'], ['parent_email', false, ''], ['school_name', false, ''],
      ['academy_id', false, 'ref → academies'], ['coach_id', false, 'ref → coaches'],
      ['status', false, 'PENDING_VERIFICATION (default) / APPROVED_ACTIVE / REJECTED'],
    ],
  },
  {
    table: 'bookings', pk: 'booking_id',
    about: 'One meet entry (registration) per swimmer per meet.',
    cols: [
      ['_ref', false, 'e.g. B1'], ['tournament_id', true, 'ref → tournaments'], ['swimmer_id', true, 'ref → swimmers'],
      ['booked_by', false, 'ref → users'], ['base_fee', false, '₹'], ['relay_fee', false, '₹'], ['platform_fee', false, '₹'],
      ['total_amount', true, '₹'], ['relay_selected', false, YES_NO], ['im_selected', false, YES_NO],
      ['payment_status', false, 'PENDING / PAID / FAILED'], ['booking_ref', false, ''], ['approval_status', false, 'PENDING / APPROVED / REJECTED'],
    ],
  },
  {
    table: 'event_entries', pk: 'entry_id',
    about: 'The races a swimmer entered in a meet.',
    cols: [
      ['_ref', false, 'e.g. E1'], ['booking_id', false, 'ref → bookings'], ['swimmer_id', true, 'ref → swimmers'],
      ['tournament_id', true, 'ref → tournaments'], ['event_name', true, 'e.g. 50m Freestyle'], ['stroke', false, ''],
      ['distance', false, '25 / 50 / 100 / 200 / 400'], ['category', true, 'U-10 / U-12 / U-14 / U-16'], ['gender', true, 'Boy / Girl'],
      ['seed_time_ms', false, 'Time like 00:34.50, or NT'], ['is_relay', false, YES_NO], ['is_im', false, YES_NO],
    ],
  },
  {
    table: 'heat_rows', pk: 'heat_row_id',
    about: 'Heats and lanes (and results once times are in).',
    cols: [
      ['_ref', false, ''], ['tournament_id', true, 'ref → tournaments'], ['event_entry_id', true, 'ref → event_entries'],
      ['pool_label', false, ''], ['event_no', false, ''], ['heat_number', true, ''], ['lane_number', true, ''],
      ['finish_time_ms', false, 'Time like 00:33.48'], ['status', false, 'OK / DNS / DNF / DQ'], ['dq_code', false, 'FS / IT / IS / IK / OT / LV / ET'],
      ['points_awarded', false, ''], ['official_rank', false, ''],
    ],
  },
];
