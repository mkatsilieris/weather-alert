/**
 * METAR: the report an airport's weather station publishes every 20-60 minutes. Unlike everything
 * else in the app it is an observation, not a model: somebody (or a sensor) saw the rain.
 */

/** The report itself, without the forecast (NOSIG / TEMPO / BECMG) and the remarks that may follow. */
const observed = (raw: string) => raw.split(/\s(?:NOSIG|TEMPO|BECMG|RMK)\b/)[0];

/**
 * Rain, drizzle, snow or hail falling AT the station. Not "in the vicinity" (VCSH), and not
 * "recent" (RERA), which has stopped.
 */
export function metarHasRain(raw: string): boolean {
  return /\s[-+]?(?:MI|BC|PR|DR|BL|SH|TS|FZ)?(?:RA|DZ|SN|SG|PL|GR|GS|UP)[A-Z]*(?=\s|$)/.test(observed(raw));
}

/** False for an automatic station whose weather sensor is missing: it writes // in place of the weather. */
export const metarSeesWeather = (raw: string): boolean => !/\s\/\/(?=\s|$)/.test(observed(raw));
