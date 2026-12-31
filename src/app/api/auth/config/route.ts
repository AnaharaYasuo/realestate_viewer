import { NextResponse } from 'next/server';
import { getPublicAuthConfig } from '@/lib/auth-session';

export async function GET() {
  return NextResponse.json(getPublicAuthConfig(), { status: 200 });
}
