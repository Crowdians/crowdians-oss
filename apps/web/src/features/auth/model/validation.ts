const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_MIN_LENGTH = 8;
export const OTP_LENGTH = 6;

export const isValidEmail = (value: string) => EMAIL_PATTERN.test(value.trim());
export const isValidPassword = (value: string) => value.length >= PASSWORD_MIN_LENGTH;
