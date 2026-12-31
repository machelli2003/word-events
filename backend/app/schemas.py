"""What each form may send. Money is always whole pesewas (GH₵1 = 100)."""
import re
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, HttpUrl, StringConstraints, model_validator

EVENT_TYPES = ["Wedding", "Engagement", "Funeral", "Birthday", "Graduation", "Conference", "Church programme", "Corporate event", "Other"]
STATUSES = ["PENDING", "AWAITING_PAYMENT", "CONFIRMED", "COMPLETED", "CANCELLED"]
EventType = Literal[tuple(EVENT_TYPES)]
Status = Literal[tuple(STATUSES)]
Role = Literal["SUPER_ADMIN", "MANAGER", "RECEPTIONIST", "ACCOUNTANT", "STAFF"]
Method = Literal["CASH", "MOBILE_MONEY", "BANK_TRANSFER", "CARD"]
EXPENSE_METHODS = Method
ExpenseCategory = Literal["CLEANING", "MAINTENANCE", "UTILITIES", "SUPPLIES", "SALARIES", "OTHER"]
GalleryCategory = Literal["EVENT_HALLS", "WEDDINGS", "CELEBRATIONS", "CONFERENCES", "FACILITIES", "PREMISES"]


def _phone(value: str) -> str:
    """024 932 3268, 0249323268 and +233249323268 are all kept as +233249323268."""
    digits = re.sub(r"[^\d+]", "", value)
    if local := re.fullmatch(r"(?:\+?233|0)(\d{9})", digits):
        return f"+233{local[1]}"
    if re.fullmatch(r"\+[1-9]\d{7,14}", digits):
        return digits
    raise ValueError("Enter a valid phone number, for example 024 932 3268.")


def _time(value: str) -> str:
    if not re.fullmatch(r"([01]\d|2[0-3]):(00|30)", value):
        raise ValueError("Choose a time on the hour or half hour.")
    return value


blank_to_none = BeforeValidator(lambda v: None if isinstance(v, str) and not v.strip() else v)


def text(longest: int, shortest: int = 1):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=shortest, max_length=longest)]


def optional(longest: int):
    return Annotated[Annotated[str, StringConstraints(strip_whitespace=True, max_length=longest)] | None, blank_to_none]


Phone = Annotated[str, AfterValidator(_phone)]
Email = Annotated[EmailStr, AfterValidator(str.lower)]
OptionalEmail = Annotated[Email | None, blank_to_none]
Link = Annotated[HttpUrl, AfterValidator(str)]
OptionalLink = Annotated[Link | None, blank_to_none]
Time = Annotated[str, AfterValidator(_time)]
Money = Annotated[int, Field(ge=0, le=1_000_000_000)]
SomeMoney = Annotated[int, Field(ge=1, le=1_000_000_000)]
Password = Annotated[str, Field(min_length=10, max_length=128)]
Month = Annotated[str, StringConstraints(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]


class Form(BaseModel):
    model_config = ConfigDict(extra="ignore")


class Login(Form):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class NewPassword(Form):
    current: str = Field(max_length=200)
    next: Password


class BookingCore(Form):
    hallId: int
    eventType: EventType
    eventDate: date
    startTime: Time
    durationHours: int = Field(ge=1, le=24)
    guestCount: int = Field(ge=1, le=100_000)
    fullName: text(100, 2)
    phone: Phone
    specialRequests: optional(1500) = None

    @property
    def starts(self) -> datetime:
        return datetime.fromisoformat(f"{self.eventDate}T{self.startTime}:00+00:00")


class PublicBooking(BookingCore):
    email: Email
    serviceIds: list[int] = Field(default=[], max_length=30)


class ServiceLine(Form):
    serviceId: int | None = None
    name: text(80)
    price: Money | None = None


class StaffBooking(BookingCore):
    email: OptionalEmail = None
    hallPrice: Money | None = None
    cleaningFee: Money | None = None
    services: list[ServiceLine] = Field(default=[], max_length=30)


class FindBooking(Form):
    reference: text(20)
    phone: Phone


class PayNow(Form):
    kind: Literal["DEPOSIT", "FULL"]


class Reference(Form):
    reference: text(80)


class StatusChange(Form):
    status: Status
    reason: optional(300) = None


class PaymentIn(Form):
    amount: SomeMoney
    method: Method
    reference: optional(80) = None
    note: optional(300) = None
    receivedOn: date


class RefundIn(Form):
    amount: SomeMoney
    reason: text(300)


class NoteIn(Form):
    body: text(1000)


class BlockIn(Form):
    hallId: int | None = None
    startDate: date
    endDate: date
    startTime: Annotated[Time | None, blank_to_none] = None
    endTime: Annotated[Time | None, blank_to_none] = None
    reason: text(120)


class HallIn(Form):
    name: text(80, 2)
    summary: text(160)
    description: text(1500)
    capacityMin: int = Field(ge=1)
    capacityMax: int = Field(ge=1, le=100_000)
    venuePrice: Money
    cleaningFee: Money
    facilities: list[text(60)] = Field(max_length=30)
    active: bool = True
    sortOrder: int | None = None

    @model_validator(mode="after")
    def in_order(self):
        if self.capacityMax < self.capacityMin:
            raise ValueError("The most guests must be at least the fewest.")
        return self


class HallPatch(Form):
    active: bool | None = None
    venuePrice: Money | None = None
    cleaningFee: Money | None = None


class Order(Form):
    ids: list[int] = Field(max_length=1000)


class CustomerIn(Form):
    fullName: text(100, 2)
    phone: Phone
    email: OptionalEmail = None
    notes: optional(1000) = None


class ServiceIn(Form):
    """An extra or a package. A package is a service with a list of what it includes."""
    name: text(80, 2)
    description: text(300)
    price: Money | None = None
    isPackage: bool = False
    includes: list[text(100)] = Field(default=[], max_length=30)
    active: bool = True
    sortOrder: int = 0


class GalleryPatch(Form):
    caption: text(160) | None = None
    category: GalleryCategory | None = None
    published: bool | None = None


class TestimonialIn(Form):
    name: text(100)
    event: text(100)
    quote: text(600)
    published: bool = True


class EnquiryIn(Form):
    name: text(100, 2)
    phone: Phone
    email: OptionalEmail = None
    message: text(2000, 5)


class EnquiryPatch(Form):
    status: Literal["NEW", "REPLIED", "CLOSED"]


class TaskIn(Form):
    title: text(120)
    assigneeId: int | None = None


class TaskPatch(Form):
    title: text(120) | None = None
    assigneeId: int | None = None
    done: bool | None = None


class StaffIn(Form):
    name: text(100, 2)
    email: Email
    phone: Annotated[Phone | None, blank_to_none] = None
    role: Role
    active: bool = True
    password: Annotated[Password | None, blank_to_none] = None


class SettingsIn(Form):
    """Every business rule the owner can change. Only what is sent is saved."""
    businessName: text(100) = None
    phone: Phone = None
    whatsapp: Phone = None
    email: OptionalEmail = None
    address: text(250) = None
    plusCode: text(60) = None
    directionsUrl: Link = None
    openingInfo: text(160) = None
    instagram: OptionalLink = None
    facebook: OptionalLink = None
    tiktok: OptionalLink = None
    # Website words
    tagline: text(160) = None
    heroText: text(200) = None
    aboutTitle: text(120) = None
    aboutText: text(3000) = None
    seoTitle: text(70) = None
    seoDescription: text(170) = None
    privacyText: text(20_000) = None
    termsText: text(20_000) = None
    # Booking rules
    requireApproval: bool = None
    requestHoldHours: int = Field(None, ge=1, le=720)
    paymentHoldHours: int = Field(None, ge=1, le=720)
    oneEventPerDay: bool = None
    defaultDurationHrs: int = Field(None, ge=1, le=24)
    setupHours: int = Field(None, ge=0, le=24)
    cleanupHours: int = Field(None, ge=0, le=24)
    minNoticeDays: int = Field(None, ge=0, le=90)
    maxAdvanceMonths: int = Field(None, ge=1, le=36)
    checklist: list[text(120)] = Field(None, max_length=30)
    # Payment rules
    allowFull: bool = None
    allowDeposit: bool = None
    depositType: Literal["PERCENT", "AMOUNT"] = None
    depositPercent: int = Field(None, ge=1, le=100)
    depositAmount: SomeMoney = None
    balanceDueDays: int = Field(None, ge=0, le=90)
    paymentInstructions: optional(600) = None
    reminderDays: int = Field(None, ge=1, le=30)
