export interface PrivacyCheckResult {
  hasPrivateInfo: boolean;
  reasons: ('name' | 'school' | 'phone' | 'address')[];
}

const PHONE_PATTERNS = [
  /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/,
  /\b0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}\b/,
  /\b\d{3}[-.\s]\d{3,4}[-.\s]\d{4}\b/,
  /\b(?:my\s+phone(?:\s+number)?|phone\s+number|call\s+me\s+at)\b/i,
  /전화번호|핸드폰\s*번호/,
];

const NAME_PATTERNS = [
  /\bmy\s+name\s+is\b/i,
  /\bi(?:'m|\s+am)\s+called\b/i,
  /\b(?:i\s+am|i'm)\s+(?:kim|lee|park|choi|jung|kang|cho|yoon|jang|lim|han|oh|seo|shin|kwon|hwang|ahn|song|jeon|hong|yoo|ko|moon|yang|son|bae|baek|heo|nam|noh|sim|ha|kwak|sung|cha|ju)\s+[a-z]{2,}\b/i,
  /\b(?:이름은|제\s*이름)\b/,
  /[가-힣]{2,4}(?:입니다|이에요|예요)/,
];

const SCHOOL_PATTERNS = [
  /\b(?!(?:a|the|my|our|this|that|to|at|in|from|after|before|every|next|last|high|middle|elementary)\b)[a-zA-Z0-9-]+\s+(?:middle|high|elementary)\s+school\b/i,
  /\b(?:my\s+school\s+is|school\s+name\s+is|i\s+attend|i\s+go\s+to\s+[a-z]+\s+school)\b/i,
  /\b(?:at|to|in|from)\s+(?!(?:a|the|my|our|this|that|high|middle|elementary|art|music|cram|summer|night|sunday|after)\b)[A-Z][a-zA-Z]{2,}\s+school\b/,
  /[가-힣]+(?:초등학교|중학교|고등학교)/,
];

const ADDRESS_PATTERNS = [
  /\b(?:i\s+live\s+in|i\s+live\s+at|my\s+address\s+is|live\s+near)\b/i,
  /\b[a-zA-Z]{2,}-(?:dong|gu|si|gun|eup|myeon|ro|gil)\b/i,
  /\b\d{1,4}\s+[a-zA-Z]{2,}\s+(?:street|st|avenue|ave|road|rd|apt|apartment)\b/i,
  /[가-힣]{2,}(?:동|구|시|로|길)\s*\d*/,
];

export function checkPrivacy(text: string): PrivacyCheckResult {
  const value = text.trim();
  if (!value) {
    return { hasPrivateInfo: false, reasons: [] };
  }

  const reasons: ('name' | 'school' | 'phone' | 'address')[] = [];

  if (NAME_PATTERNS.some((re) => re.test(value))) {
    reasons.push('name');
  }
  if (SCHOOL_PATTERNS.some((re) => re.test(value))) {
    reasons.push('school');
  }
  if (PHONE_PATTERNS.some((re) => re.test(value))) {
    reasons.push('phone');
  }
  if (ADDRESS_PATTERNS.some((re) => re.test(value))) {
    reasons.push('address');
  }

  return {
    hasPrivateInfo: reasons.length > 0,
    reasons,
  };
}
