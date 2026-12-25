// The shape of every record the demo keeps. Money is in whole pesewas (GH₵1 = 100).
const list = <T extends string>(...v: T[]) => Object.fromEntries(v.map((x) => [x, x])) as { [K in T]: K };

export const Role = list("SUPER_ADMIN", "MANAGER", "RECEPTIONIST");
export type Role = keyof typeof Role;
export const BookingStatus = list("PENDING", "AWAITING_PAYMENT", "CONFIRMED", "CANCELLED", "COMPLETED");
export type BookingStatus = keyof typeof BookingStatus;
export type BookingSource = "WEBSITE" | "STAFF";
export const PaymentMethod = list("CASH", "MOBILE_MONEY", "BANK_TRANSFER", "CARD", "SIMULATED");
export type PaymentMethod = keyof typeof PaymentMethod;
export const ExpenseCategory = list("CLEANING", "MAINTENANCE", "UTILITIES", "SUPPLIES", "OTHER");
export type ExpenseCategory = keyof typeof ExpenseCategory;
export const GalleryCategory = list("EVENT_HALLS", "WEDDINGS", "CELEBRATIONS", "CONFERENCES", "FACILITIES", "PREMISES");
export type GalleryCategory = keyof typeof GalleryCategory;
export const EnquiryStatus = list("NEW", "REPLIED", "CLOSED");
export type EnquiryStatus = keyof typeof EnquiryStatus;

/** tokenVersion goes up on password change, role change or deactivation, which ends older sessions. */
export type User = { id: number; name: string; email: string; phone: string | null; passwordHash: string; role: Role; active: boolean; tokenVersion: number; lastLoginAt: Date | null; isDemo: boolean; createdAt: Date };
export type Hall = { id: number; slug: string; name: string; summary: string; description: string; capacityMin: number; capacityMax: number; venuePrice: number; cleaningFee: number; facilities: string[]; active: boolean; sortOrder: number; createdAt: Date; updatedAt: Date };
export type HallPhoto = { id: number; hallId: number; url: string; alt: string; sortOrder: number };
/** Dates staff have closed. A null hall closes the whole centre. */
export type HallBlock = { id: number; hallId: number | null; startDate: Date; endDate: Date; reason: string; isDemo: boolean; createdAt: Date };
export type Customer = { id: number; fullName: string; phone: string; email: string | null; notes: string | null; isDemo: boolean; createdAt: Date };
/** A null price means "quoted by reception": the centre does not publish one. */
export type Service = { id: number; name: string; description: string; price: number | null; active: boolean; sortOrder: number };
/** Contact details are kept apart from the customer record, so entering someone else's number never shows their details. */
export type Booking = { id: number; reference: string; accessToken: string; hallId: number; customerId: number; contactName: string; contactPhone: string; contactEmail: string | null; eventType: string; guestCount: number; startsAt: Date; endsAt: Date; specialRequests: string | null; hallPrice: number; cleaningFee: number; servicesTotal: number; total: number; status: BookingStatus; source: BookingSource; cancelReason: string | null; isDemo: boolean; createdAt: Date; updatedAt: Date };
/** Name and price are copied, so later price changes never alter an old booking. */
export type BookingService = { id: number; bookingId: number; serviceId: number | null; name: string; price: number | null };
export type Payment = { id: number; bookingId: number; amount: number; method: PaymentMethod; reference: string | null; note: string | null; receivedAt: Date; voidedAt: Date | null; recordedById: number | null; isDemo: boolean };
export type BookingNote = { id: number; bookingId: number; authorId: number | null; body: string; createdAt: Date };
export type BookingActivity = { id: number; bookingId: number; userId: number | null; message: string; createdAt: Date };
export type Expense = { id: number; category: ExpenseCategory; description: string; amount: number; spentOn: Date; recordedById: number | null; isDemo: boolean; createdAt: Date };
export type GalleryImage = { id: number; url: string; caption: string; category: GalleryCategory; sortOrder: number; published: boolean; createdAt: Date };
export type Enquiry = { id: number; name: string; phone: string; email: string | null; message: string; status: EnquiryStatus; isDemo: boolean; createdAt: Date };
export type Settings = { id: number; businessName: string; tagline: string; phone: string; whatsapp: string; email: string | null; address: string; plusCode: string; directionsUrl: string; openingInfo: string; oneEventPerDay: boolean; defaultDurationHrs: number; turnaroundHours: number; minNoticeDays: number; maxAdvanceMonths: number; depositPercent: number; paymentInstructions: string; simulatedPayments: boolean };

// Records with everything they can be joined to. A join is only filled in when the query asks for it.
type Named = { name: string };
export type PaymentRow = Payment & { booking: Booking; recordedBy: Named | null };
export type BookingRow = Booking & { hall: Hall & { photos: HallPhoto[] }; customer: Customer; services: BookingService[]; payments: PaymentRow[]; notes: (BookingNote & { author: Named | null })[]; activities: (BookingActivity & { user: Named | null })[] };
export type HallRow = Hall & { photos: HallPhoto[]; bookings: BookingRow[]; _count: { bookings: number } };
export type CustomerRow = Customer & { bookings: BookingRow[] };
export type BlockRow = HallBlock & { hall: Named | null };
export type ExpenseRow = Expense & { recordedBy: Named | null };
export type ActivityRow = BookingActivity & { user: Named | null; booking: Booking };
