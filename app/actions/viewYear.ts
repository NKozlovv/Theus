'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { VIEW_YEAR_COOKIE } from '@/lib/viewPeriod';

/**
 * Remembers the year picked in the top bar until the browser closes. Null
 * follows the latest year — not stored as a number, so it moves on by itself
 * when a new year starts.
 */
export async function setViewYearAction(year: number | null): Promise<void> {
  const cookieStore = await cookies();
  if (Number.isInteger(year) && year! >= 1970 && year! <= 2999) {
    cookieStore.set(VIEW_YEAR_COOKIE, String(year), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });
  } else {
    cookieStore.delete(VIEW_YEAR_COOKIE);
  }
  revalidatePath('/', 'layout');
}
