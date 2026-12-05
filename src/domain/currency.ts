const countryCurrencies: Record<string, string> = {
  AE: 'AED', AF: 'AFN', AL: 'ALL', AM: 'AMD', AO: 'AOA', AR: 'ARS', AT: 'EUR', AU: 'AUD',
  AZ: 'AZN', BA: 'BAM', BB: 'BBD', BD: 'BDT', BE: 'EUR', BG: 'BGN', BH: 'BHD', BI: 'BIF',
  BM: 'BMD', BN: 'BND', BO: 'BOB', BR: 'BRL', BS: 'BSD', BW: 'BWP', BY: 'BYN', BZ: 'BZD',
  CA: 'CAD', CH: 'CHF', CL: 'CLP', CN: 'CNY', CO: 'COP', CR: 'CRC', CU: 'CUP', CV: 'CVE',
  CZ: 'CZK', DE: 'EUR', DK: 'DKK', DO: 'DOP', DZ: 'DZD', EG: 'EGP', ES: 'EUR', EE: 'EUR',
  ET: 'ETB', FI: 'EUR', FJ: 'FJD', FR: 'EUR', GB: 'GBP', GE: 'GEL', GH: 'GHS', GI: 'GIP',
  GM: 'GMD', GN: 'GNF', GT: 'GTQ', GY: 'GYD', HK: 'HKD', HN: 'HNL', HR: 'EUR', HU: 'HUF',
  ID: 'IDR', IE: 'EUR', IL: 'ILS', IN: 'INR', IQ: 'IQD', IR: 'IRR', IS: 'ISK', IT: 'EUR',
  JM: 'JMD', JO: 'JOD', JP: 'JPY', KE: 'KES', KG: 'KGS', KH: 'KHR', KR: 'KRW', KW: 'KWD',
  KZ: 'KZT', LA: 'LAK', LB: 'LBP', LK: 'LKR', MA: 'MAD', MD: 'MDL', MG: 'MGA', MK: 'MKD',
  MM: 'MMK', MN: 'MNT', MO: 'MOP', MR: 'MRU', MU: 'MUR', MV: 'MVR', MW: 'MWK', MX: 'MXN',
  MY: 'MYR', MZ: 'MZN', NA: 'NAD', NG: 'NGN', NI: 'NIO', NL: 'EUR', NO: 'NOK', NP: 'NPR',
  NZ: 'NZD', OM: 'OMR', PA: 'PAB', PE: 'PEN', PH: 'PHP', PK: 'PKR', PL: 'PLN', PT: 'EUR',
  PY: 'PYG', QA: 'QAR', RO: 'RON', RS: 'RSD', RU: 'RUB', RW: 'RWF', SA: 'SAR', SE: 'SEK',
  SG: 'SGD', SI: 'EUR', SK: 'EUR', TH: 'THB', TN: 'TND', TR: 'TRY', TW: 'TWD', TZ: 'TZS',
  UA: 'UAH', UG: 'UGX', US: 'USD', UY: 'UYU', UZ: 'UZS', VE: 'VES', VN: 'VND', ZA: 'ZAR',
  ZM: 'ZMW', ZW: 'ZWG',
}

export function currencyForCountry(countryCode?: string): string | undefined {
  return countryCode ? countryCurrencies[countryCode.toUpperCase()] : undefined
}

export function formatCurrencyInput(amount: number, currencyCode: string): string {
  const fractionDigits = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }).resolvedOptions().maximumFractionDigits
  return amount.toFixed(fractionDigits)
}
