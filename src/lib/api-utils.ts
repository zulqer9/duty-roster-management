import { NextResponse } from 'next/server';
import { ForbiddenError, UnauthorizedError } from './auth';

export function handleApiError(err: unknown) {
  if (err instanceof UnauthorizedError) {
    return NextResponse.json({ error: err.message }, { status: 401 });
  }
  if (err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: 403 });
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  const status = message.includes('immutable') || message.includes('Cannot') ? 409 : 400;
  return NextResponse.json({ error: message }, { status });
}
