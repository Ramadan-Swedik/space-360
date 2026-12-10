// What the API can say to a person. A refusal carries a key from here as
// its message (and the numbers that go in it as params), never a sentence:
// the app says it in the person's language. REST callers get the same keys,
// which stay stable while the wording changes.
//
// Only data here: the browser imports this file for the words.
//
// A key with a count has plural forms: English needs _one and _other,
// Arabic six (_zero, _one, _two, _few, _many, _other). {{count}} and the
// other params are filled in by the app.

// U+2066…U+2069 keep a number with spaces in it ("091 234 5678") reading
// left to right inside an Arabic sentence.
const ltr = (text: string) => `⁦${text}⁩`;

export const apiWords = {
	en: {
		phoneRequired: "Write a phone number",
		phoneNotLibyan: "A Libyan mobile number, like 091 234 5678",
		slugTooShort: "At least 3 characters",
		slugTooLong: "At most 40 characters",
		slugShape: "Letters, numbers and single dashes, like tanmia-open-day",
		fullNameRequired: "Write the full name",
		fullNameTooLong: "At most 100 characters",
		listTooLong: "At most 500 people",
		listRepeats: "Already on the list (person {{person}})",
		endBeforeStart: "It has to end after it starts",
		noSuchSpace: "No such space",
		spaceOutOfService: "This space is out of service",
		layoutNotThisSpace: "That layout doesn't belong to this space",
		spaceHolds_one: "This space holds at most {{count}} person",
		spaceHolds_other: "This space holds at most {{count}} people",
		spaceTaken: "This space is already booked for that time",
		noSuchBooking: "No such booking",
		bookingPaid: "This booking is paid, so only reception can change it",
		bookingOver: "This booking is already over",
		listOverHeadcount: "More people on the list than the headcount",
		noSuchHall: "No such hall",
		eventsInHalls: "Events are held in a hall",
		hallOutOfService: "This hall is out of service",
		noteTooLong: "At most 500 characters",
		noSuchPlan: "This plan isn't on sale",
		applicationOpen:
			"You already have an application waiting. Staff will answer it first.",
		noSuchApplication: "No such application",
		alreadyDecided:
			"Someone already answered this application. Refresh to see the answer.",
		layoutNotThisHall: "That layout isn't one of this hall's",
		hallSeats_one: "Set as {{layout}}, the hall seats {{count}}",
		hallSeats_other: "Set as {{layout}}, the hall seats {{count}}",
		hallTaken: "The hall is booked for part of that time",
		linkTaken: "Another event has this link",
		databaseDown: "The database can't be reached",
		signInFirst: "Sign in first",
		staffOnly: "Only the venue's staff can open this",
		staffSignInAgain: "Staff sign in again every 8 hours. Sign in to continue.",
		draftEmpty: "Type what you'd like to book",
		draftTooLong: "At most 300 characters",
		draftingOff:
			"Typing a booking is off on this server. Fill in the form instead.",
		draftRunning: "Your last sentence is still being read. Wait for it.",
		draftTooSlow: "That took too long. Try again, or fill in the form.",
		draftFailed: "That couldn't be read. Try again, or fill in the form.",
	},
	ar: {
		phoneRequired: "اكتب رقم الهاتف",
		phoneNotLibyan: `رقم محمول ليبي، مثل ${ltr("091 234 5678")}`,
		slugTooShort: "3 أحرف على الأقل",
		slugTooLong: "40 حرفًا على الأكثر",
		slugShape:
			"حروف إنجليزية صغيرة وأرقام وشرطة واحدة بينها، مثل tanmia-open-day",
		fullNameRequired: "اكتب الاسم الكامل",
		fullNameTooLong: "100 حرف على الأكثر",
		listTooLong: "500 شخص على الأكثر",
		listRepeats: "مكرر في القائمة (الشخص رقم {{person}})",
		endBeforeStart: "يجب أن ينتهي بعد أن يبدأ",
		noSuchSpace: "هذه المساحة غير موجودة",
		spaceOutOfService: "هذه المساحة خارج الخدمة",
		layoutNotThisSpace: "هذا الترتيب ليس من ترتيبات هذه المساحة",
		spaceHolds_zero: "هذه المساحة لا تتسع لأحد",
		spaceHolds_one: "تتسع هذه المساحة لشخص واحد على الأكثر",
		spaceHolds_two: "تتسع هذه المساحة لشخصين على الأكثر",
		spaceHolds_few: "تتسع هذه المساحة لـ {{count}} أشخاص على الأكثر",
		spaceHolds_many: "تتسع هذه المساحة لـ {{count}} شخصًا على الأكثر",
		spaceHolds_other: "تتسع هذه المساحة لـ {{count}} شخص على الأكثر",
		spaceTaken: "هذه المساحة محجوزة في ذلك الوقت",
		noSuchBooking: "هذا الحجز غير موجود",
		bookingPaid: "هذا الحجز مدفوع، ولا يغيّره إلا الاستقبال",
		bookingOver: "هذا الحجز انتهى",
		listOverHeadcount: "عدد من في القائمة أكبر من عدد الحضور",
		noSuchHall: "هذه القاعة غير موجودة",
		eventsInHalls: "الفعاليات تُقام في قاعة",
		hallOutOfService: "هذه القاعة خارج الخدمة",
		noteTooLong: "500 حرف على الأكثر",
		noSuchPlan: "هذه الباقة غير متاحة",
		applicationOpen: "لديك طلب ينتظر الرد. سيرد عليه الموظفون أولًا.",
		noSuchApplication: "هذا الطلب غير موجود",
		alreadyDecided: "ردّ أحدهم على هذا الطلب من قبل. حدّث الصفحة لترى الرد.",
		layoutNotThisHall: "هذا الترتيب ليس من ترتيبات هذه القاعة",
		hallSeats_zero: "بترتيب {{layout}} لا تتسع القاعة لأحد",
		hallSeats_one: "بترتيب {{layout}} تتسع القاعة لشخص واحد",
		hallSeats_two: "بترتيب {{layout}} تتسع القاعة لشخصين",
		hallSeats_few: "بترتيب {{layout}} تتسع القاعة لـ {{count}} أشخاص",
		hallSeats_many: "بترتيب {{layout}} تتسع القاعة لـ {{count}} شخصًا",
		hallSeats_other: "بترتيب {{layout}} تتسع القاعة لـ {{count}} شخص",
		hallTaken: "القاعة محجوزة في جزء من هذا الوقت",
		linkTaken: "هذا الرابط لفعالية أخرى",
		databaseDown: "تعذّر الوصول إلى قاعدة البيانات",
		signInFirst: "سجّل الدخول أولًا",
		staffOnly: "هذه الصفحة لموظفي المكان فقط",
		staffSignInAgain: "يسجّل الموظفون الدخول كل 8 ساعات. سجّل الدخول للمتابعة.",
		draftEmpty: "اكتب ما تريد حجزه",
		draftTooLong: "300 حرف على الأكثر",
		draftingOff: "كتابة الحجز متوقفة على هذا الخادم. املأ النموذج بدلًا منها.",
		draftRunning: "ما زلنا نقرأ جملتك السابقة. انتظرها.",
		draftTooSlow: "استغرق ذلك وقتًا طويلًا. حاول مرة أخرى، أو املأ النموذج.",
		draftFailed: "تعذّرت قراءة ذلك. حاول مرة أخرى، أو املأ النموذج.",
	},
};

type Words = keyof typeof apiWords.en;

// A key as the API sends it: without the plural suffix; the count picks it.
type WithoutPlural<K> = K extends `${infer Base}_${"one" | "other"}` ? Base : K;
export type ApiMessage = WithoutPlural<Words>;

// Marks a string as one of the API's messages, so a typo is a type error.
export const message = (key: ApiMessage) => key;
