/* /api/hw/<path>: the pages' only way to the API (see src/hypewar/apiProxy.ts). */
import { forward } from '../../../../src/hypewar/apiProxy';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // the test-money request sends Solana transactions

type Ctx = { params: Promise<{ path: string[] }> };
export async function GET(req: Request, { params }: Ctx) { return forward(req, (await params).path); }
export async function HEAD(req: Request, { params }: Ctx) { return forward(req, (await params).path); }
export async function POST(req: Request, { params }: Ctx) { return forward(req, (await params).path); }
