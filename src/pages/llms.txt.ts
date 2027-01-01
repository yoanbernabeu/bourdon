import type { APIRoute } from 'astro';
import { plain } from '../app/about.ts';
export const GET: APIRoute = ({ site }) => new Response(plain(site!));
