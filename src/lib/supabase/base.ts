// Where the app's backend answers, and what its login cookie is called.
export const BASE = "/api/db";
export const COOKIE = { name: "tagged-login" };
/** The client library wants a "public key"; ours means "nobody is logged in". */
export const NOBODY = "public";
