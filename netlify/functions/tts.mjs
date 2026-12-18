/* Netlify Functions (v2) орамасы — логика api/tts.js файлында. */
import * as h from '../../api/tts.js';
export default async (req) => {
  const fn = h[req.method];
  return fn ? fn(req) : new Response('Method Not Allowed', { status: 405 });
};
export const config = { path: '/api/tts' };
