/** The plugin's version, as package.json says (plugin.test.ts checks they agree), and how it names itself to the services it asks. */
export const VERSION = '0.1.0';
/** createHttp adds Kiosko and its site (https://kioskolcd.dev) after this: Wikimedia asks for a User-Agent that says who asks. Never anything about the person. */
export const AGENT = `kiosko-plugin-daily/${VERSION}`;
