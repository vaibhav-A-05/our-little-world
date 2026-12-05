import {dispatch} from '../../../../lib/server.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=30;
export async function GET(req,{params}){return dispatch(req,(await params).path);}
export async function POST(req,{params}){return dispatch(req,(await params).path);}
