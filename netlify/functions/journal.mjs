/* Netlify Functions (v2) орамасы — логика api/journal.js файлында. */
import * as h from '../../api/journal.js';
export default async (req) => {
  const fn = h[req.method];
  return fn ? fn(req) : new Response('Method Not Allowed', { status: 405 });
};
export const config = { path: '/api/journal' };
