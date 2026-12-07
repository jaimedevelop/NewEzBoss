const emailPart = String.raw`[a-zA-Z0-9!#$%&'*+\x2f=?^_\x60\x7b\x7c\x7d~\x2d]+`;
const domainLabel = String.raw`[a-zA-Z0-9](?:[a-zA-Z0-9\x2d]*[a-zA-Z0-9])?`;

export const customerEmailPattern = String.raw`${emailPart}(?:\.${emailPart})*@(?:${domainLabel}\.)+[a-zA-Z]{2,}`;
const customerEmail = new RegExp(`^(?:${customerEmailPattern})$`);

export const validCustomerEmail = (value: string) => !value || customerEmail.test(value);
export const customerPhoneDigits = (value: string) => value.replace(/[^0-9]/g, '');
