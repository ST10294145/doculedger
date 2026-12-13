// Shows an amount like "R 2 530,00" (negative amounts keep their minus sign)
export function money(value) {
  return Number(value).toLocaleString('en-ZA', { style: 'currency', currency: 'ZAR' });
}

// Shows a date and time in South African format
export function dateTime(value) {
  return new Date(value).toLocaleString('en-ZA');
}