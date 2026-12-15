// Who can use beri at all (Discord usernames, not display names). Everyone else
// gets a private "beri is private for now" message. Empty list = everyone can use it.
export const ALLOWED_USERS = [
  'basicallyahucklberi',
  'basicallyafruitt',
  'hucklberiatlast',
  'fighterjetisgood',
  'bruhyolol',
  'sunnystar0532',
  'nimpika',
  'theohhh.', // the period is part of the username
];

export function isAllowed(user) {
  return ALLOWED_USERS.length === 0 || ALLOWED_USERS.includes(user.username.toLowerCase());
}
