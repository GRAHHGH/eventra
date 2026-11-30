// utils/dbErrors.js - turn database errors into messages a person can understand
const { flash } = require('../middleware/auth');

// Returns a friendly message, or null when the error is something unexpected.
function friendly(err) {
  switch (err.code) {
    case 'ER_SIGNAL_EXCEPTION':          // our triggers / procedures: SIGNAL ... MESSAGE_TEXT
      return err.sqlMessage;
    case 'ER_DUP_ENTRY':
      return 'That value already exists. Please choose a different one.';
    case 'ER_CHECK_CONSTRAINT_VIOLATED':
      return 'One of the values breaks a rule (for example a date range or a negative number).';
    case 'ER_ROW_IS_REFERENCED_2':
      return 'This record is in use by other records, so it cannot be deleted.';
    case 'ER_NO_REFERENCED_ROW_2':
      return 'A selected value no longer exists. Refresh and try again.';
    default:
      return null;
  }
}

// Run an action; on an expected DB error flash it and redirect back, else rethrow (500 page)
async function tryAction(req, res, backUrl, fn) {
  try {
    await fn();
  } catch (err) {
    const msg = friendly(err);
    if (!msg) throw err;
    flash(req, 'error', msg);
    res.redirect(backUrl);
  }
}

module.exports = { friendly, tryAction };
