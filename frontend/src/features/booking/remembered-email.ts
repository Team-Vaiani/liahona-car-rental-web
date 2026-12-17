/**
 * The email a booking was just made with, remembered in this browser tab (sessionStorage), so the pay
 * page does not ask for it again right after the request is sent, nor when PayMongo sends the customer
 * back. Links opened later (from an email, on another device) still ask for it.
 */

const key = (reference: string) => `booking-email:${reference.toUpperCase()}`;

export function rememberBookingEmail(reference: string, email: string): void {
  try {
    sessionStorage.setItem(key(reference), email);
  } catch {
    // Storage blocked (private mode): the page asks for the email instead.
  }
}

export function recallBookingEmail(reference: string): string | null {
  try {
    return sessionStorage.getItem(key(reference));
  } catch {
    return null;
  }
}
