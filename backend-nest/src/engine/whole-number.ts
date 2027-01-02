/** A setting that counts something. Anything but a whole number above zero gives the usual value. */
export function wholeNumber(value: string | undefined, usual: number): number {
  const number = Number(value?.trim() || NaN);
  return Number.isInteger(number) && number > 0 ? number : usual;
}
