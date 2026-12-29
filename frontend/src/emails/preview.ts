import { content } from "@/content";
import { addDaysISO, todayISO } from "@/lib/dates";
import { splitDownPayment } from "@/lib/pricing";
import type { RenderedEmail } from "./layout";
import { SITE_URL } from "@/lib/site";
import {
  balanceReceivedEmail,
  bookingCancelledEmail,
  bookingConfirmedEmail,
  confirmSignupEmail,
  documentsApprovedEmail,
  documentsRejectedEmail,
  emailChangeEmail,
  loginCodeEmail,
  messageReceivedEmail,
  paymentReminderEmail,
  requestReceivedEmail,
  passwordCodeEmail,
  resetPasswordEmail,
  staffBookingCancelledEmail,
  staffInviteEmail,
  staffNewMessageEmail,
  staffNewRequestEmail,
  staffPaymentReportedEmail,
  type EmailBooking,
  type EmailMessage,
} from "./templates";

/** Made-up booking details for the Admin > Emails preview. Nothing here is a real customer. */
const pickupDate = addDaysISO(todayISO(), 8);
const SAMPLE: EmailBooking = {
  reference: "RC-K7M2QA",
  customerName: "Juan dela Cruz",
  vehicleName: "SUV",
  pickup: { location: "NAIA Terminal 3, Pasay", date: pickupDate, time: "10:00" },
  returnTrip: { location: "NAIA Terminal 3, Pasay", date: addDaysISO(pickupDate, 3), time: "10:00" },
  total: 12000,
  paymentDeadline: new Date(Date.now() + 24 * 3_600_000).toISOString(),
  rejectionReason: "The photo of your valid ID is blurry and the name cannot be read. Please send a clearer photo.",
};
const SAMPLE_CUSTOMER_EMAIL = "juan.delacruz@example.com";
const SAMPLE_DOWN_PAYMENT = splitDownPayment(SAMPLE.total).downPayment;
const SAMPLE_MESSAGE: EmailMessage = {
  name: "Maria Santos",
  email: "maria.santos@example.com",
  phone: "0917 555 0123",
  message: "Hi! Do you have a van with a driver for 12 people on 14 December, from the airport to Boracay?",
};
const SAMPLE_LINK = `${SITE_URL}/auth/callback?token_hash=sample&type=signup`;
const paidAt = new Date().toISOString();

export const EMAIL_PREVIEWS = [
  {
    id: "requestReceived",
    to: SAMPLE_CUSTOMER_EMAIL,
    render: () =>
      requestReceivedEmail(SAMPLE, {
        number: `${SAMPLE.reference}-1`,
        paidAt,
        method: content.enums.paymentMethod.card,
        amount: SAMPLE.total,
      }),
  },
  {
    id: "staffNewRequest",
    to: content.emails.staffInbox,
    render: () => staffNewRequestEmail(SAMPLE, { bookingId: "bkg-sample" }),
  },
  { id: "documentsApproved", to: SAMPLE_CUSTOMER_EMAIL, render: () => documentsApprovedEmail(SAMPLE) },
  { id: "documentsRejected", to: SAMPLE_CUSTOMER_EMAIL, render: () => documentsRejectedEmail(SAMPLE) },
  {
    id: "bookingConfirmed",
    to: SAMPLE_CUSTOMER_EMAIL,
    render: () =>
      bookingConfirmedEmail(
        { ...SAMPLE, downPayment: SAMPLE_DOWN_PAYMENT, balance: SAMPLE.total - SAMPLE_DOWN_PAYMENT },
        {
          number: `${SAMPLE.reference}-1`,
          paidAt,
          method: content.enums.paymentMethod.gcash,
          amount: SAMPLE_DOWN_PAYMENT,
          balance: SAMPLE.total - SAMPLE_DOWN_PAYMENT,
        },
      ),
  },
  { id: "paymentReminder", to: SAMPLE_CUSTOMER_EMAIL, render: () => paymentReminderEmail(SAMPLE) },
  {
    id: "balanceReceived",
    to: SAMPLE_CUSTOMER_EMAIL,
    render: () =>
      balanceReceivedEmail(SAMPLE, {
        number: `${SAMPLE.reference}-2`,
        paidAt,
        method: content.enums.paymentMethod.pay_at_pickup,
        amount: SAMPLE.total - SAMPLE_DOWN_PAYMENT,
      }),
  },
  {
    id: "staffPaymentReported",
    to: content.emails.staffInbox,
    render: () =>
      staffPaymentReportedEmail(SAMPLE, {
        bookingId: "bkg-sample",
        method: content.enums.paymentMethod.gcash,
        amount: SAMPLE.total,
        receiptReference: "5012 345 678",
      }),
  },
  {
    id: "bookingCancelled",
    to: SAMPLE_CUSTOMER_EMAIL,
    render: () => bookingCancelledEmail({ ...SAMPLE, cancelledBy: "staff", cancellationKind: "company", staffReason: "We have no vehicle available for your date.", refund: SAMPLE.total }),
  },
  {
    id: "staffBookingCancelled",
    to: content.emails.staffInbox,
    render: () =>
      staffBookingCancelledEmail({ ...SAMPLE, cancellationReason: "Our flight was moved to the following week." }, { bookingId: "bkg-sample" }),
  },
  { id: "staffNewMessage", to: content.emails.staffInbox, render: () => staffNewMessageEmail(SAMPLE_MESSAGE, { leadId: "lead-sample" }) },
  { id: "messageReceived", to: SAMPLE_MESSAGE.email, render: () => messageReceivedEmail(SAMPLE_MESSAGE) },
  { id: "confirmSignup", to: SAMPLE_CUSTOMER_EMAIL, render: () => confirmSignupEmail({ name: SAMPLE.customerName, link: SAMPLE_LINK }) },
  { id: "loginCode", to: SAMPLE_CUSTOMER_EMAIL, render: () => loginCodeEmail({ code: "482913" }) },
  { id: "staffInvite", to: "new.staff@example.com", render: () => staffInviteEmail({ link: SAMPLE_LINK }) },
  { id: "resetPassword", to: SAMPLE_CUSTOMER_EMAIL, render: () => resetPasswordEmail({ link: SAMPLE_LINK }) },
  { id: "passwordCode", to: "staff@example.com", render: () => passwordCodeEmail({ code: "604217" }) },
  {
    id: "emailChange",
    to: "juan.new@example.com",
    render: () => emailChangeEmail({ link: SAMPLE_LINK, newEmail: "juan.new@example.com", toNewAddress: true }),
  },
] as const satisfies readonly { id: keyof typeof content.admin.emails.templates; to: string; render: () => RenderedEmail }[];

export type EmailPreviewId = (typeof EMAIL_PREVIEWS)[number]["id"];
