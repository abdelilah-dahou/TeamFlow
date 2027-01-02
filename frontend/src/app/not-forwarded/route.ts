/**
 * next.config.ts sends calls here that the web app does not pass on to the API: each has a caller
 * of its own (the scheduler, the bots' computer) that uses the API's address.
 */
const refuse = () =>
  Response.json({ message: "This address is not available through the web app. Use the address of the API." }, { status: 403 });

export { refuse as GET, refuse as POST, refuse as PUT, refuse as PATCH, refuse as DELETE, refuse as OPTIONS };
