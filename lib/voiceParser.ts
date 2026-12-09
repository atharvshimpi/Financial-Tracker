export type ParsedVoice = {
  amount?: string;
  type?: "income" | "expense";
  name?: string;
  categoryKeyword?: string;
  paymentMethod?: "cash" | "upi" | "credit_card";
};

// Maps parser keywords → fragments to match against category.name in DB
export const CATEGORY_KEYWORD_MAP: Record<string, string[]> = {
  food:             ["food", "dining", "restaurant"],
  groceries:        ["groceries", "grocery"],
  transport:        ["transport", "transportation"],
  transportation:   ["transport", "transportation"],
  shopping:         ["shopping"],
  entertainment:    ["entertainment"],
  health:           ["health", "healthcare"],
  healthcare:       ["health", "healthcare"],
  education:        ["education"],
  rent:             ["rent"],
  utilities:        ["utilities", "bills"],
  salary:           ["salary"],
  freelance:        ["freelance"],
  investment:       ["investment"],
  personal:         ["personal care", "personal"],
  "personal care":  ["personal care", "personal"],
  vacation:         ["vacation"],
  travel:           ["vacation"],
  business:         ["business"],
  interests:        ["interests", "interest"],
  interest:         ["interests", "interest"],
  gift:             ["gift"],
  misc:             ["miscellaneous", "misc"],
  miscellaneous:    ["miscellaneous"],
};

const EXPENSE_TRIGGERS =
  /\b(spent|spend|paid|pay|bought|buy|purchased|purchase|ordered|order|debited|deducted)\b/i;
const INCOME_VERB_TRIGGERS =
  /\b(received|receive|got|earned|earn|credited)\b/i;
const INCOME_NOUN_TRIGGERS =
  /\b(salary|income)\b/i;

const WORD_MULTIPLIERS: Record<string, number> = {
  hundred: 100, thousand: 1000, k: 1000, lakh: 100_000, lac: 100_000,
};

const CATEGORY_PATTERNS: Array<{ re: RegExp; keyword: string }> = [
  { re: /\b(food|lunch|dinner|breakfast|restaurant|cafe|eat|snack|meal|pizza|burger|biryani|swiggy|zomato|dominos)\b/i, keyword: "food" },
  { re: /\b(grocery|groceries|vegetable|fruit|sabzi|dmart|bigbasket|blinkit|zepto|kirana)\b/i,                          keyword: "groceries" },
  { re: /\b(transport|transportation|auto|cab|uber|ola|bus|metro|train|rapido|fuel|petrol|toll|parking|rickshaw)\b/i,   keyword: "transport" },
  { re: /\b(shopping|clothes|clothing|shirt|shoes|amazon|flipkart|myntra|meesho)\b/i,                                   keyword: "shopping" },
  { re: /\b(electricity|water bill|gas bill|recharge|internet|broadband|mobile bill|wifi|jio|airtel)\b/i,               keyword: "utilities" },
  { re: /\b(movie|cinema|netflix|hotstar|prime|spotify|game|concert|entertainment)\b/i,                                 keyword: "entertainment" },
  { re: /\b(medicine|doctor|hospital|medical|pharmacy|health|healthcare|clinic|chemist|apollo)\b/i,                     keyword: "health" },
  { re: /\b(rent|house rent|flat rent|maintenance|society charges)\b/i,                                                  keyword: "rent" },
  { re: /\b(education|course|fees|tuition|school|college|udemy|coursera|books)\b/i,                                     keyword: "education" },
  { re: /\b(salary|wages|stipend|bonus|incentive|hike)\b/i,                                                             keyword: "salary" },
  { re: /\b(freelance|project|client payment|consulting)\b/i,                                                           keyword: "freelance" },
  { re: /\b(investment|mutual fund|stock|dividend|sip|returns)\b/i,                                                     keyword: "investment" },
  { re: /\b(personal care|grooming|haircut|salon|spa|beauty|skincare)\b/i,                                              keyword: "personal" },
  { re: /\b(vacation|holiday|trip|travel|tour)\b/i,                                                                     keyword: "vacation" },
  { re: /\b(business|profit|revenue)\b/i,                                                                               keyword: "business" },
  { re: /\b(interests?)\b/i,                                                                                             keyword: "interests" },
  { re: /\b(gift|present)\b/i,                                                                                           keyword: "gift" },
  { re: /\b(misc|miscellaneous)\b/i,                                                                                     keyword: "misc" },
];

const EXPLICIT_CAT = /\bcategory\s+(\w+(?:\s+\w+)?)\b/i;

const PAYMENT_PATTERNS: Array<{ re: RegExp; method: "cash" | "upi" | "credit_card" }> = [
  { re: /\b(upi|gpay|phonepe|paytm|google pay|neft|imps|netbanking|bhim)\b/i, method: "upi" },
  { re: /\b(card|credit card|debit card|visa|mastercard|rupay|swipe)\b/i,     method: "credit_card" },
  { re: /\b(cash|note|coin|atm)\b/i,                                           method: "cash" },
];

// Filler words stripped when extracting the transaction name
const FILLER =
  /(?:₹|\brs\.?(?=\s|$|\d)|\b(?:upi|gpay|phonepe|paytm|google pay|cash|card|credit card|debit card|via|using|by|on|for|from|to|the|a|an|and|rupees?)\b)/gi;

export function parseVoiceTranscript(transcript: string): ParsedVoice {
  const result: ParsedVoice = {};

  // ── Type ──────────────────────────────────────────────────────────────────
  if (INCOME_VERB_TRIGGERS.test(transcript))    result.type = "income";
  else if (EXPENSE_TRIGGERS.test(transcript))   result.type = "expense";
  else if (INCOME_NOUN_TRIGGERS.test(transcript)) result.type = "income";

  // ── Amount — handles "500", "1,500", "5k", "1.5 lakh" ────────────────────
  const amtMatch = transcript.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:(lakh|lac|thousand|hundred|k)\b)?/i);
  if (amtMatch) {
    let val = parseFloat(amtMatch[1].replace(/,/g, ""));
    const mul = amtMatch[2]?.toLowerCase();
    if (mul && WORD_MULTIPLIERS[mul]) val *= WORD_MULTIPLIERS[mul];
    if (!isNaN(val) && val > 0) result.amount = val.toString();
  }

  // ── Category — only set when user explicitly says "category X" ─────────────
  // Bare keywords like "groceries" alone go to the name, not the category.
  const explicitCat = transcript.match(EXPLICIT_CAT);
  if (explicitCat?.[1]) {
    const word = explicitCat[1].trim().toLowerCase();
    result.categoryKeyword = CATEGORY_KEYWORD_MAP[word]
      ? word
      : CATEGORY_PATTERNS.find(({ re }) => re.test(word))?.keyword ?? word;
  }

  // ── Payment method ────────────────────────────────────────────────────────
  for (const { re, method } of PAYMENT_PATTERNS) {
    if (re.test(transcript)) { result.paymentMethod = method; break; }
  }

  // ── Name: strip all recognised tokens, clean up remainder ────────────────
  const name = transcript
    .replace(new RegExp(EXPLICIT_CAT.source, "gi"), "")
    .replace(new RegExp(EXPENSE_TRIGGERS.source, "gi"), "")
    .replace(new RegExp(INCOME_VERB_TRIGGERS.source, "gi"), "")
    .replace(new RegExp(INCOME_NOUN_TRIGGERS.source, "gi"), "")
    .replace(/(\d[\d,]*(?:\.\d+)?)\s*(?:(lakh|lac|thousand|hundred|k)\b|rupees?\b|rs\.?(?=\s|$|\d)|₹)?/gi, "")
    .replace(FILLER, "")
    .replace(/\s+/g, " ")
    .trim();

  // Pure correction phrases ("Category Groceries", "UPI", bare category word, etc.)
  // have no amount and no transaction-type trigger — don't overwrite the existing name.
  const isPureCorrection =
    !result.amount &&
    !result.type &&
    (result.categoryKeyword !== undefined || result.paymentMethod !== undefined);

  if (!isPureCorrection && name.length >= 2) result.name = name[0].toUpperCase() + name.slice(1);

  return result;
}
